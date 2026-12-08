import 'dart:convert';
import 'dart:io';
import 'dart:math';

typedef BlankModuleCreate =
    Future<CreatedModule> Function(
      String businessId,
      BlankModuleDraft draft,
      String idempotencyKey,
    );

typedef ModuleCommand =
    Future<Map<String, Object?>> Function(
      String businessId,
      String commandId,
      Map<String, Object?> body,
      String idempotencyKey,
    );

String newModuleRequestKey() {
  final random = Random.secure();
  return base64UrlEncode(List.generate(24, (_) => random.nextInt(256)));
}

enum FieldKind {
  shortText('short-text', 'Short text'),
  longText('long-text', 'Long text'),
  integer('integer', 'Integer'),
  decimal('decimal', 'Decimal'),
  money('money', 'Money (INR)'),
  date('date', 'Date'),
  time('time', 'Time'),
  boolean('boolean', 'Yes or no'),
  url('url', 'URL');

  const FieldKind(this.value, this.label);

  final String value;
  final String label;
}

class DraftField {
  const DraftField(this.label, this.kind);

  final String label;
  final FieldKind kind;
}

class BlankModuleDraft {
  const BlankModuleDraft(this.label, this.recordTypeLabel, this.fields);

  final String label;
  final String recordTypeLabel;
  final List<DraftField> fields;

  Map<String, Object> toJson() => {
    'label': label,
    'recordTypeLabel': recordTypeLabel,
    'fields': [
      for (final field in fields)
        {'label': field.label, 'kind': field.kind.value},
    ],
  };
}

class CreatedModule {
  const CreatedModule(
    this.id,
    this.recordTypeId,
    this.version, {
    this.fields = const [],
  });

  final String id;
  final String recordTypeId;
  final int version;
  final List<CreatedField> fields;
}

class CreatedField {
  const CreatedField(this.id, this.label, this.kind);

  final String id;
  final String label;
  final FieldKind kind;
}

class BlankModuleRejection implements Exception {
  const BlankModuleRejection(this.status, {this.code});

  final int status;
  final String? code;
}

class BlankModuleApi {
  BlankModuleApi(this.origin, this.accessToken, this.client, {this.transport}) {
    final secure = origin.scheme == 'https';
    final loopback =
        origin.scheme == 'http' &&
        const {'localhost', '127.0.0.1', '::1'}.contains(origin.host);
    if ((!secure && !loopback) || origin.userInfo.isNotEmpty) {
      throw ArgumentError('Use HTTPS or a disposable loopback server.');
    }
  }

  final Uri origin;
  final Future<String> Function() accessToken;
  final HttpClient client;
  final ModuleCommand? transport;

  Future<CreatedModule> create(
    String businessId,
    BlankModuleDraft draft,
    String idempotencyKey,
  ) async {
    final result = await command(businessId, 'configuration.module.create@1', {
      'input': draft.toJson(),
    }, idempotencyKey);
    if (result case {
      'id': final String id,
      'recordTypeId': final String typeId,
      'version': final int version,
      'fields': final List<Object?> fields,
    } when id.isNotEmpty && typeId.isNotEmpty && version == 1) {
      final parsed = fields
          .map((field) {
            if (field case {
              'id': final String fieldId,
              'label': final String label,
              'kind': final String kind,
            }) {
              final matching = FieldKind.values.where(
                (item) => item.value == kind,
              );
              if (matching.length == 1)
                return CreatedField(fieldId, label, matching.single);
            }
            throw const FormatException('Invalid field result.');
          })
          .toList(growable: false);
      return CreatedModule(id, typeId, version, fields: parsed);
    }
    throw const FormatException('Invalid module result.');
  }

  Future<Map<String, Object?>> command(
    String businessId,
    String commandId,
    Map<String, Object?> input,
    String key,
  ) async {
    if (!RegExp(r'^(0|[1-9][0-9]*)[A-Z]+$').hasMatch(businessId) ||
        !RegExp(r'^[a-z][a-z0-9.-]+@[1-9][0-9]*$').hasMatch(commandId)) {
      throw const BlankModuleRejection(422);
    }
    final send = transport;
    if (send != null) return send(businessId, commandId, input, key);
    final token = await accessToken();
    final path = '/v1/businesses/$businessId/commands/$commandId';
    final request = await client
        .postUrl(origin.resolve(path))
        .timeout(const Duration(seconds: 15));
    request.followRedirects = false;
    request.headers.contentType = ContentType.json;
    request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
    request.headers.set('Idempotency-Key', key);
    request.write(jsonEncode(input));
    final response = await request.close().timeout(const Duration(seconds: 15));
    final body = await response
        .transform(utf8.decoder)
        .join()
        .timeout(const Duration(seconds: 15));
    if (const {400, 401, 403, 409, 412, 422}.contains(response.statusCode)) {
      final decoded = jsonDecode(body);
      throw BlankModuleRejection(
        response.statusCode,
        code: decoded is Map && decoded['code'] is String
            ? decoded['code'] as String
            : null,
      );
    }
    if (response.statusCode != HttpStatus.ok) {
      throw const FormatException('Unexpected command response.');
    }
    final result = jsonDecode(body);
    if (result is Map<String, Object?>) return result;
    throw const FormatException('Invalid command result.');
  }
}
