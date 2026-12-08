import 'dart:convert';
import 'dart:io';

import 'package:dailio_operator/operator_session.dart';
import 'package:flutter_test/flutter_test.dart';

class TestVault implements RefreshVault {
  String? token;
  @override
  Future<String?> read() async => token;
  @override
  Future<void> replace(String? value) async {
    token = value;
  }
}

class TestGoogle implements GoogleCredential {
  String? nonce;
  bool cleared = false;
  @override
  Future<String> credential(String value) async {
    nonce = value;
    return 'synthetic-google-identity';
  }

  @override
  Future<void> clear() async {
    cleared = true;
  }
}

String fake(String letter) => List.filled(43, letter).join();

void main() {
  test(
    'Google nonce binding, refresh serialization and command retry use the protected transport',
    () async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      addTearDown(() => server.close(force: true));
      final client = HttpClient();
      addTearDown(() => client.close(force: true));
      final vault = TestVault();
      final google = TestGoogle();
      var refreshCount = 0;
      var usedBinding = '';
      var revoked = false;
      var commandCount = 0;
      Map<String, Object> tokens(String seed) => {
        'sessionId': '1A',
        'accessToken': fake(seed),
        'refreshToken': fake(seed.toLowerCase()),
      };

      server.listen((request) async {
        final response = request.response;
        response.headers.contentType = ContentType.json;
        final raw = await utf8.decoder.bind(request).join();
        final json = raw.isEmpty ? <String, dynamic>{} : jsonDecode(raw) as Map;
        switch (request.uri.path) {
          case '/v1/identity/mobile/intents':
            usedBinding = json['clientBinding'] as String;
            expect(usedBinding.length, 43);
            response.write(
              jsonEncode({'state': 'state', 'nonce': 'nonce-for-device'}),
            );
          case '/v1/identity/mobile/finish':
            expect(json, {
              'state': 'state',
              'clientBinding': usedBinding,
              'idToken': 'synthetic-google-identity',
            });
            response.write(jsonEncode(tokens('A')));
          case '/v1/identity/mobile/refresh':
            refreshCount++;
            expect(json['refreshToken'], fake(refreshCount == 1 ? 'a' : 'b'));
            response.write(jsonEncode(tokens(refreshCount == 1 ? 'B' : 'C')));
          case '/v1/operator/businesses':
          case '/v1/operator/businesses/2A/context':
            if (request.headers.value('Authorization') ==
                'Bearer ${fake('A')}') {
              response.statusCode = 401;
            } else {
              expect(
                request.headers.value('Authorization'),
                'Bearer ${fake('B')}',
              );
              response.write(
                jsonEncode(
                  request.uri.path.endsWith('context')
                      ? {
                          'id': '2A',
                          'name': 'Training',
                          'navigation': ['workspace'],
                        }
                      : {
                          'items': [
                            {'id': '2A', 'name': 'Training'},
                          ],
                          'next': null,
                        },
                ),
              );
            }
          case '/v1/businesses/2A/commands/record.edit@1':
            commandCount++;
            expect(
              request.headers.value('Idempotency-Key'),
              'fixture-module-command',
            );
            expect(json, {
              'input': {'label': 'Note'},
            });
            if (commandCount == 1) {
              expect(
                request.headers.value('Authorization'),
                'Bearer ${fake('B')}',
              );
              response.statusCode = 401;
            } else {
              expect(
                request.headers.value('Authorization'),
                'Bearer ${fake('C')}',
              );
              response.write('{"status":"saved"}');
            }
          case '/v1/identity/mobile/logout':
            expect(json['refreshToken'], fake('c'));
            revoked = true;
            response.statusCode = 204;
          default:
            response.statusCode = 404;
        }
        await response.close();
      });
      final api = OperatorApi(
        Uri.parse('http://127.0.0.1:${server.port}'),
        client,
        vault,
        google,
      );
      expect(await api.restore(), false);
      expect(await api.signIn(), true);
      expect(google.nonce, 'nonce-for-device');
      await Future.wait([api.businesses(), api.context('2A')]);
      expect(refreshCount, 1);
      expect(vault.token, fake('b'));
      expect(
        await api.command('2A', 'record.edit@1', {
          'input': {'label': 'Note'},
        }, 'fixture-module-command'),
        {'status': 'saved'},
      );
      expect(commandCount, 2);
      expect(refreshCount, 2);
      await api.signOut();
      expect(revoked, true);
      expect(google.cleared, true);
      expect(vault.token, isNull);
      await expectLater(
        api.context('2A'),
        throwsA(
          isA<OperatorResponse>().having(
            (error) => error.status,
            'status',
            401,
          ),
        ),
      );
    },
  );
}
