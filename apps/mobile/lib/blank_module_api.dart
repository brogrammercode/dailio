import 'dart:convert';
import 'dart:io';

typedef BlankModuleCreate =
    Future<CreatedModule> Function(
      String businessId,
      BlankModuleDraft draft,
      String idempotencyKey,
    );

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
  const CreatedModule(this.id, this.recordTypeId, this.version);

  final String id;
  final String recordTypeId;
  final int version;
}

class BlankModuleRejection implements Exception {
  const BlankModuleRejection(this.status);

  final int status;
}

class BlankModuleApi {
  BlankModuleApi(this.origin, this.accessToken, this.client) {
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

  Future<CreatedModule> create(
    String businessId,
    BlankModuleDraft draft,
    String idempotencyKey,
  ) async {
    if (!RegExp(r'^(0|[1-9][0-9]*)[A-Z]+$').hasMatch(businessId)) {
      throw const BlankModuleRejection(422);
    }
    final token = await accessToken();
    final path =
        '/v1/businesses/$businessId/commands/configuration.module.create@1';
    final request = await client
        .postUrl(origin.resolve(path))
        .timeout(const Duration(seconds: 15));
    request.followRedirects = false;
    request.headers.contentType = ContentType.json;
    request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
    request.headers.set('Idempotency-Key', idempotencyKey);
    request.write(jsonEncode({'input': draft.toJson()}));
    final response = await request.close().timeout(const Duration(seconds: 15));
    final body = await response
        .transform(utf8.decoder)
        .join()
        .timeout(const Duration(seconds: 15));
    if (const {400, 401, 403, 409, 422}.contains(response.statusCode)) {
      throw BlankModuleRejection(response.statusCode);
    }
    if (response.statusCode != HttpStatus.ok) {
      throw const FormatException('Unexpected command response.');
    }
    final result = jsonDecode(body);
    if (result case {
      'id': final String id,
      'recordTypeId': final String typeId,
      'version': final int version,
    } when id.isNotEmpty && typeId.isNotEmpty && version == 1) {
      return CreatedModule(id, typeId, version);
    }
    throw const FormatException('Invalid module result.');
  }
}
