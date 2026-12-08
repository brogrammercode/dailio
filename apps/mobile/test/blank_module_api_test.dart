import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:dailio_operator/blank_module_api.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test(
    'transport sends the versioned command to a real loopback server',
    () async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      addTearDown(() => server.close(force: true));
      final client = HttpClient();
      addTearDown(() => client.close(force: true));
      final received = Completer<Map<String, Object?>>();
      server.listen((request) async {
        received.complete({
          'method': request.method,
          'path': request.uri.path,
          'authorization': request.headers.value(
            HttpHeaders.authorizationHeader,
          ),
          'key': request.headers.value('Idempotency-Key'),
          'body': jsonDecode(await utf8.decoder.bind(request).join()),
        });
        request.response.write(
          '{"id":"6A","recordTypeId":"10A","version":1,"fields":[]}',
        );
        await request.response.close();
      });
      final api = BlankModuleApi(
        Uri.parse('http://127.0.0.1:${server.port}'),
        () async => 'synthetic-token',
        client,
      );
      final created = await api.create(
        '2A',
        const BlankModuleDraft('Checks', 'Check', []),
        'fixture-request-key',
      );
      expect(created.recordTypeId, '10A');
      expect(await received.future, {
        'method': 'POST',
        'path': '/v1/businesses/2A/commands/configuration.module.create@1',
        'authorization': 'Bearer synthetic-token',
        'key': 'fixture-request-key',
        'body': {
          'input': {
            'label': 'Checks',
            'recordTypeLabel': 'Check',
            'fields': [],
          },
        },
      });
    },
  );
}
