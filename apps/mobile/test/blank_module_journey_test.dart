import 'dart:io';
import 'dart:typed_data';

import 'package:dailio_operator/blank_module_api.dart';
import 'package:dailio_operator/blank_module_journey.dart';
import 'package:dailio_operator/record_uploads.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets(
    'visually configures, previews, publishes, activates and creates linked records',
    (tester) async {
      final called = <(String, Map<String, Object?>, String)>[];
      var activateAttempts = 0;
      var records = 0;
      final uploadsCalled = <String>[];
      final file = LocalAttachment(
        'synthetic.pdf',
        'application/pdf',
        Uint8List.fromList([1, 2, 3]),
      );
      final uploads = RecordUploads(() => 'test-session', (path, bytes) async {
        expect(bytes, file.bytes);
        uploadsCalled.add(path);
        return {'id': '15A', 'state': 'ready'};
      });
      addTearDown(uploads.dispose);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: BlankModuleJourney(
              businessId: '2A',
              sessionId: 'test-session',
              businessName: 'Training cafe',
              uploads: uploads,
              pickAttachments: () async => [file],
              create: (business, draft, key) async {
                expect(business, '2A');
                expect(draft.label, 'Closing checks');
                expect(draft.recordTypeLabel, 'Check');
                expect(draft.fields.single.label, 'Note');
                return const CreatedModule(
                  '6A',
                  '10A',
                  1,
                  fields: [CreatedField('7A', 'Note', FieldKind.shortText)],
                );
              },
              command: (business, name, body, key) async {
                expect(business, '2A');
                called.add((name, body, key));
                switch (name) {
                  case 'configuration.relationship.add@1':
                    return {'fieldId': '7B', 'version': 2};
                  case 'configuration.preview.run@1':
                    return {'passed': true};
                  case 'configuration.module.publish@1':
                    return {'publishedVersion': 2};
                  case 'configuration.module.activate@1':
                    return ++activateAttempts == 1
                        ? {
                            'state': 'pending',
                            'checks': {
                              'entitlement': true,
                              'dependency': true,
                              'provider': false,
                            },
                          }
                        : {'state': 'active'};
                  case 'custom-record.create@1':
                    if (called.where((entry) => entry.$1 == name).length == 1)
                      throw const SocketException('Synthetic timeout');
                    records++;
                    return {
                      'id': '14${records == 1 ? "A" : "B"}',
                      if (records == 1)
                        'attachments': [
                          {'id': '15A', 'state': 'pending'},
                        ],
                    };
                  default:
                    throw StateError('Unexpected command');
                }
              },
            ),
          ),
        ),
      );
      Future<void> tap(String label) async {
        final target = find.text(label);
        await tester.ensureVisible(target.last);
        await tester.tap(target.last);
        await tester.pumpAndSettle();
      }

      await tester.enterText(
        find.byType(TextFormField).at(0),
        'Closing checks',
      );
      await tester.enterText(find.byType(TextFormField).at(1), 'Check');
      await tap('Add field');
      await tester.enterText(find.byType(TextFormField).at(2), 'Note');
      await tap('Save draft');
      await tap('Add related record field');
      await tester.enterText(find.byType(TextField).first, 'Synthetic note');
      await tap('Run preview');
      expect(find.text('Synthetic preview passed.'), findsOneWidget);
      await tap('Publish');
      await tap('Check readiness');
      expect(find.text('Activation pending — provider setup.'), findsOneWidget);
      expect(find.text('Save record'), findsNothing);
      await tap('Check readiness');
      expect(find.text('Module active.'), findsOneWidget);
      expect(find.text('Synthetic note'), findsNothing);
      await tester.enterText(find.byType(TextField).first, 'First');
      await tap('Choose attachments');
      expect(find.text('synthetic.pdf'), findsOneWidget);
      expect(uploadsCalled, isEmpty);
      await tap('Save record');
      expect(uploadsCalled, isEmpty);
      expect(
        find.text('The outcome is unknown. Retry the same request.'),
        findsOneWidget,
      );
      await tap('Retry action');
      expect(find.text('Record 1 saved.'), findsOneWidget);
      expect(
        uploadsCalled.single,
        '/v1/businesses/2A/records/14A/attachments/15A',
      );

      await tester.enterText(find.byType(TextField).first, 'Second');
      await tester.tap(find.byType(DropdownButtonFormField<String>));
      await tester.pumpAndSettle();
      await tap('Record 1');
      await tap('Save record');
      expect(find.text('Record 2 saved.'), findsOneWidget);
      final preview = called
          .firstWhere((entry) => entry.$1 == 'configuration.preview.run@1')
          .$2;
      expect(preview['expectedVersion'], 2);
      expect((preview['input'] as Map)['synthetic'], true);
      final creates = called
          .where((entry) => entry.$1 == 'custom-record.create@1')
          .toList();
      expect(creates[0].$3, creates[1].$3);
      expect(creates[0].$2, creates[1].$2);
      expect((creates[0].$2['input'] as Map)['attachments'], [
        file.declaration,
      ]);
      expect(creates[2].$2, {
        'resourceId': '10A',
        'expectedVersion': 2,
        'input': {
          'values': {
            '7A': 'Second',
            '7B': ['14A'],
          },
        },
      });
    },
  );
}
