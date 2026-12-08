import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class BusinessSummary {
  const BusinessSummary(this.id, this.name);
  final String id;
  final String name;

  factory BusinessSummary.parse(Object? raw) {
    if (raw case {'id': final String id, 'name': final String name}) {
      if (_platformId.hasMatch(id) && name.isNotEmpty)
        return BusinessSummary(id, name);
    }
    throw const FormatException('Invalid Business');
  }
}

class BusinessPage {
  const BusinessPage(this.businesses, this.next);
  final List<BusinessSummary> businesses;
  final String? next;
}

class OperatorContext {
  const OperatorContext(this.business, this.navigation);
  final BusinessSummary business;
  final Set<String> navigation;
}

class OperatorResponse implements Exception {
  const OperatorResponse(this.status, {this.code});
  final int status;
  final String? code;
}

abstract interface class OperatorGateway {
  String? get sessionId;
  Future<bool> restore();
  Future<bool> signIn();
  Future<void> signOut();
  Future<BusinessPage> businesses({String? after});
  Future<OperatorContext> context(String businessId);
}

abstract interface class RefreshVault {
  Future<String?> read();
  Future<void> replace(String? refreshToken);
}

class SecureRefreshVault implements RefreshVault {
  const SecureRefreshVault();
  static const _key = 'dailio.operator.refresh';
  static const _storage = FlutterSecureStorage(
    iOptions: IOSOptions(
      accessibility: KeychainAccessibility.first_unlock_this_device,
    ),
  );

  @override
  Future<String?> read() => _storage.read(key: _key);
  @override
  Future<void> replace(String? refreshToken) => refreshToken == null
      ? _storage.delete(key: _key)
      : _storage.write(key: _key, value: refreshToken);
}

abstract interface class GoogleCredential {
  Future<String?> credential(String nonce);
  Future<void> clear();
}

class NativeGoogleCredential implements GoogleCredential {
  const NativeGoogleCredential(this.clientId);
  final String clientId;
  static const _channel = MethodChannel('app.dailio/google');

  @override
  Future<String?> credential(String nonce) {
    if (clientId.isEmpty) throw const OperatorResponse(503);
    return _channel.invokeMethod<String>('credential', {
      'clientId': clientId,
      'nonce': nonce,
    });
  }

  @override
  Future<void> clear() async {
    await _channel.invokeMethod<void>('clear');
  }
}

final _platformId = RegExp(r'^(0|[1-9][0-9]*)[A-Z]+$');
final _token = RegExp(r'^[A-Za-z0-9_-]{43}$');
final _secureRandom = Random.secure();

class _Session {
  const _Session(this.id, this.access, this.refresh);
  final String id;
  final String access;
  final String refresh;

  factory _Session.parse(Map<String, Object?> payload) {
    if (payload case {
      'sessionId': final String id,
      'accessToken': final String access,
      'refreshToken': final String refresh,
    }) {
      if (_platformId.hasMatch(id) &&
          _token.hasMatch(access) &&
          _token.hasMatch(refresh))
        return _Session(id, access, refresh);
    }
    throw const FormatException('Invalid application session');
  }
}

class OperatorApi implements OperatorGateway {
  OperatorApi(this.origin, this.client, this.vault, this.google) {
    final loopback =
        origin.scheme == 'http' &&
        const {'localhost', '127.0.0.1', '::1'}.contains(origin.host);
    if ((origin.scheme != 'https' && !loopback) ||
        !origin.hasAuthority ||
        origin.userInfo.isNotEmpty) {
      throw ArgumentError('Invalid operator API origin');
    }
  }

  final Uri origin;
  final HttpClient client;
  final RefreshVault vault;
  final GoogleCredential google;
  _Session? _session;
  Future<void> _authQueue = Future.value();

  @override
  String? get sessionId => _session?.id;

  Future<T> _serialize<T>(Future<T> Function() action) {
    final pending = _authQueue.then((_) => action());
    _authQueue = pending.then<void>(
      (_) {},
      onError: (Object _, StackTrace __) {},
    );
    return pending;
  }

  @override
  Future<bool> restore() => _serialize(() async {
    if (_session != null) return true;
    return _rotate(await vault.read());
  });

  @override
  Future<bool> signIn() => _serialize(() async {
    final binding = base64UrlEncode(
      List.generate(32, (_) => _secureRandom.nextInt(256)),
    ).replaceAll('=', '');
    final intent = await _send(
      'POST',
      '/v1/identity/mobile/intents',
      body: {'clientBinding': binding},
    );
    if (intent case {
      'state': final String state,
      'nonce': final String nonce,
    }) {
      final credential = await google.credential(nonce);
      if (credential == null) return false;
      final payload = await _send(
        'POST',
        '/v1/identity/mobile/finish',
        body: {'state': state, 'clientBinding': binding, 'idToken': credential},
      );
      await _store(_Session.parse(payload));
      return true;
    }
    throw const FormatException('Invalid Google sign-in request');
  });

  Future<void> _store(_Session session) async {
    await vault.replace(session.refresh);
    _session = session;
  }

  Future<bool> _rotate(String? refresh) async {
    if (refresh == null) return false;
    try {
      final payload = await _send(
        'POST',
        '/v1/identity/mobile/refresh',
        body: {'refreshToken': refresh},
      );
      await _store(_Session.parse(payload));
      return true;
    } on OperatorResponse catch (error) {
      if (error.status != 401) rethrow;
      _session = null;
      await vault.replace(null);
      return false;
    }
  }

  @override
  Future<void> signOut() => _serialize(() async {
    final token = _session?.refresh ?? await vault.read();
    _session = null;
    await vault.replace(null);
    try {
      if (token != null)
        await _send(
          'POST',
          '/v1/identity/mobile/logout',
          body: {'refreshToken': token},
        );
    } finally {
      await google.clear();
    }
  });

  Future<String> accessToken() async {
    final session = _session;
    if (session == null) throw const OperatorResponse(401);
    return session.access;
  }

  Future<Map<String, Object?>> get(String path) => _authenticated("GET", path);

  Future<Map<String, Object?>> uploadAttachment(String path, List<int> bytes) =>
      _authenticated('PUT', path, bytes: bytes);

  Future<Map<String, Object?>> command(
    String businessId,
    String commandId,
    Map<String, Object?> body,
    String key,
  ) {
    if (!_platformId.hasMatch(businessId) ||
        !RegExp(r'^[a-z][a-z0-9.-]+@[1-9][0-9]*$').hasMatch(commandId) ||
        !RegExp(r'^[A-Za-z0-9_-]{16,128}$').hasMatch(key))
      throw const OperatorResponse(422);
    return _authenticated(
      'POST',
      '/v1/businesses/$businessId/commands/$commandId',
      body: body,
      key: key,
    );
  }

  Future<Map<String, Object?>> _authenticated(
    String method,
    String path, {
    Map<String, Object?>? body,
    String? key,
    List<int>? bytes,
  }) async {
    final existing = _session;
    if (existing == null) throw const OperatorResponse(401);
    try {
      final result = await _send(
        method,
        path,
        access: existing.access,
        body: body,
        key: key,
        bytes: bytes,
      );
      if (sessionId != existing.id) throw const OperatorResponse(401);
      return result;
    } on OperatorResponse catch (error) {
      if (error.status != 401) rethrow;
      final refreshed = await _serialize(() async {
        final current = _session;
        if (current == null || current.id != existing.id) return false;
        return current.access != existing.access ||
            await _rotate(current.refresh);
      });
      if (!refreshed || sessionId != existing.id) rethrow;
      final result = await _send(
        method,
        path,
        access: await accessToken(),
        body: body,
        key: key,
        bytes: bytes,
      );
      if (sessionId != existing.id) throw const OperatorResponse(401);
      return result;
    }
  }

  @override
  Future<BusinessPage> businesses({String? after}) async {
    if (after != null && !_platformId.hasMatch(after))
      throw const FormatException('Invalid Business cursor');
    final page = await get(
      '/v1/operator/businesses${after == null ? '' : '?after=$after'}',
    );
    final items = page['items'];
    final next = page['next'];
    if (items is! List ||
        (next != null && (next is! String || !_platformId.hasMatch(next)))) {
      throw const FormatException('Invalid Business list');
    }
    return BusinessPage(
      items.map(BusinessSummary.parse).toList(growable: false),
      next as String?,
    );
  }

  @override
  Future<OperatorContext> context(String businessId) async {
    if (!_platformId.hasMatch(businessId))
      throw const FormatException('Invalid Business ID');
    final payload = await get('/v1/operator/businesses/$businessId/context');
    final business = BusinessSummary.parse(payload);
    final navigation = payload['navigation'];
    if (business.id != businessId ||
        navigation is! List ||
        navigation.any((entry) => entry is! String))
      throw const FormatException('Invalid Business context');
    return OperatorContext(business, navigation.cast<String>().toSet());
  }

  Future<Map<String, Object?>> _send(
    String method,
    String path, {
    String? access,
    Map<String, Object?>? body,
    String? key,
    List<int>? bytes,
  }) async {
    final target = origin.resolve(path);
    if (target.origin != origin.origin)
      throw const FormatException('Invalid request destination');
    const timeout = Duration(seconds: 15);
    final request = await client.openUrl(method, target).timeout(timeout);
    request.followRedirects = false;
    if (key != null) request.headers.set("Idempotency-Key", key);
    if (access != null)
      request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $access');
    if (body != null) {
      request.headers.contentType = ContentType.json;
      request.write(jsonEncode(body));
    } else if (bytes != null) {
      request.headers.contentType = ContentType.binary;
      request.contentLength = bytes.length;
      request.add(bytes);
    }
    final response = await request.close().timeout(timeout);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      final raw = await response
          .transform(utf8.decoder)
          .join()
          .timeout(timeout);
      String? code;
      try {
        if (jsonDecode(raw) case {'code': final String value}) code = value;
      } on FormatException {
        // Reverse proxies may return a non-JSON error page.
      }
      throw OperatorResponse(response.statusCode, code: code);
    }
    if (response.statusCode == 204) return {};
    final raw = await response.transform(utf8.decoder).join().timeout(timeout);
    final result = jsonDecode(raw);
    if (result is! Map<String, Object?>)
      throw const FormatException('Invalid response');
    return result;
  }
}
