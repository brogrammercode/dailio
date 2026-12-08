import 'dart:async';

import 'package:dailio_operator/operator_session.dart';
import 'package:dailio_operator/operator_workspace.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets(
    'workspace renders pending, confirmed and partial states and autosaves private drafts',
    (tester) async {
      final loaded = Completer<Map<String, Object?>>();
      final claimed = Completer<Map<String, Object?>>();
      var loads = 0;
      final submitted =
          <
            ({String id, String command, Map<String, Object?> body, String key})
          >[];
      final type = {'id': '10A', 'label': 'Daily check'};
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: OperatorWorkspace(
              context: const OperatorContext(
                BusinessSummary('2A', 'Training'),
                {'workspace'},
              ),
              read: (path) async {
                expect(path, contains('/2A/'));
                if (path.endsWith('/record-types/10A'))
                  return {
                    'typeId': '10A',
                    'version': 1,
                    'fields': [
                      {'id': '7A', 'label': 'Notes', 'kind': 'short-text'},
                    ],
                    'values': <String, Object>{},
                    'draft': null,
                  };
                if (++loads == 1) return loaded.future;
                return {
                  'drafts': {'state': 'ready', 'items': []},
                  'types': {
                    'state': 'ready',
                    'items': [type],
                  },
                  'inbox': {'state': 'unavailable'},
                };
              },
              command: (id, command, body, key) async {
                submitted.add((id: id, command: command, body: body, key: key));
                if (command == 'workflow.task.claim@1') return claimed.future;
                return {'id': '1A', 'version': 1, 'status': 'saved-draft'};
              },
            ),
          ),
        ),
      );
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      loaded.complete({
        'drafts': {'state': 'ready', 'items': []},
        'types': {
          'state': 'ready',
          'items': [type],
        },
        'inbox': {
          'state': 'ready',
          'items': [
            {
              'id': '21A',
              'commandId': 'workflow.task.claim@1',
              'action': 'claim',
              'expectedVersion': 2,
              'inputSchema': <String, Object>{},
              'dueAt': '2026-12-09T12:00:00Z',
            },
          ],
        },
      });
      await tester.pumpAndSettle();
      await tester.tap(find.text('Claim'));
      await tester.pump();
      expect(find.byType(LinearProgressIndicator), findsOneWidget);
      final disabled = tester.widget<TextButton>(
        find.widgetWithText(TextButton, 'Claim'),
      );
      expect(disabled.onPressed, isNull);
      claimed.complete({'id': '21A', 'version': 3, 'status': 'claimed'});
      await tester.pumpAndSettle();
      expect(find.text('Action confirmed.'), findsOneWidget);
      expect(find.text('Temporarily unavailable.'), findsWidgets);
      expect(find.text('Daily check'), findsOneWidget);

      await tester.tap(find.text('Daily check'));
      await tester.pumpAndSettle();
      expect(find.text('Private record draft'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'Synthetic note');
      await tester.pump(const Duration(milliseconds: 1100));
      await tester.pumpAndSettle();
      expect(find.text('Draft saved.'), findsOneWidget);
      expect(submitted.map((entry) => entry.command), [
        'workflow.task.claim@1',
        'custom-record.draft.save@1',
      ]);
      expect(submitted.last.id, '2A');
      expect(submitted.last.body, {
        'resourceId': '10A',
        'expectedVersion': 1,
        'input': {
          'values': {'7A': 'Synthetic note'},
        },
      });
    },
  );

  testWidgets('forbidden workspace abandons the entire previous surface', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: OperatorWorkspace(
            context: const OperatorContext(BusinessSummary('2A', 'Training'), {
              'workspace',
            }),
            read: (_) async => throw const OperatorResponse(403),
            command: (_, _, _, _) async =>
                throw StateError('No action should be available'),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Access is unavailable.'), findsOneWidget);
    expect(find.text('Claim'), findsNothing);
    expect(find.text('Private drafts'), findsNothing);
  });
}
