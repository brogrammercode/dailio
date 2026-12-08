import 'dart:async';
import 'dart:io';

import 'package:dailio_operator/blank_module_api.dart';
import 'package:dailio_operator/blank_module_form.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets(
    'creates a draft with guided fields and retries the same request',
    (tester) async {
      final submitted = <(String, Map<String, Object>, String)>[];
      CreatedModule? module;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: BlankModuleForm(
              businessId: '2A',
              sessionId: 'fixture-session',
              businessName: 'Training cafe',
              create: (businessId, draft, key) async {
                submitted.add((businessId, draft.toJson(), key));
                if (submitted.length == 1)
                  throw const SocketException('Fixture timeout');
                return const CreatedModule('6A', '10A', 1);
              },
              onCreated: (result) => module = result,
            ),
          ),
        ),
      );
      await tester.tap(find.text('Save draft'));
      await tester.pumpAndSettle();
      expect(find.text('Enter a name.'), findsNWidgets(2));
      expect(submitted, isEmpty);

      await tester.enterText(
        find.byType(TextFormField).at(0),
        'Closing checks',
      );
      await tester.enterText(find.byType(TextFormField).at(1), 'Check');
      await tester.tap(find.text('Add field'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextFormField).at(2), 'Complete');
      await tester.tap(find.text('Short text'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Yes or no').last);
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Save draft'));
      await tester.tap(find.text('Save draft'));
      await tester.pumpAndSettle();
      expect(
        find.text('Save could not be confirmed. Retry to check this draft.'),
        findsOneWidget,
      );
      expect(
        tester.widget<TextFormField>(find.byType(TextFormField).first).enabled,
        isFalse,
      );
      await tester.ensureVisible(find.text('Retry save'));
      await tester.tap(find.text('Retry save'));
      await tester.pumpAndSettle();
      expect(submitted.length, 2);
      expect(submitted[0].$1, '2A');
      expect(submitted[0].$2, {
        'label': 'Closing checks',
        'recordTypeLabel': 'Check',
        'fields': [
          {'label': 'Complete', 'kind': 'boolean'},
        ],
      });
      expect(submitted[1].$2, submitted[0].$2);
      expect(submitted[1].$3, submitted[0].$3);
      expect(module?.id, '6A');
      expect(find.text('Module draft saved.'), findsOneWidget);
    },
  );

  testWidgets('switching Business discards a late response and old draft', (
    tester,
  ) async {
    final response = Completer<CreatedModule>();
    var opened = 0;
    Widget form(String id) => MaterialApp(
      home: Scaffold(
        body: BlankModuleForm(
          businessId: id,
          sessionId: 'fixture-session',
          businessName: 'Business $id',
          create: (_, _, _) => response.future,
          onCreated: (_) => opened++,
        ),
      ),
    );
    await tester.pumpWidget(form('2A'));
    await tester.enterText(find.byType(TextFormField).at(0), 'Private label');
    await tester.enterText(find.byType(TextFormField).at(1), 'Private type');
    await tester.tap(find.text('Save draft'));
    await tester.pump();
    expect(find.text('Saving…'), findsOneWidget);
    await tester.pumpWidget(form('2B'));
    response.complete(const CreatedModule('6A', '10A', 1));
    await tester.pumpAndSettle();
    expect(opened, 0);
    expect(find.text('Private label'), findsNothing);
    expect(find.text('Module draft saved.'), findsNothing);
    expect(find.text('Business 2B'), findsOneWidget);
  });
}
