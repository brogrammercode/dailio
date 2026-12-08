import 'dart:async';
import 'dart:typed_data';

import 'package:dailio_operator/record_uploads.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets(
    'a failed upload stays bound to the saved record across Business switches',
    (tester) async {
      final first = Completer<Map<String, Object?>>();
      final called = <String>[];
      String? session = '1A';
      final uploads = RecordUploads(() => session, (path, _) async {
        called.add(path);
        if (called.length == 1) return first.future;
        return {'id': '4A', 'state': 'ready'};
      });
      addTearDown(uploads.dispose);
      Future<void> show(String business) async {
        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: ScopedUploadPanel(
                key: ValueKey(business),
                uploads: uploads,
                session: '1A',
                business: business,
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
      }

      final payload = LocalAttachment(
        'synthetic.pdf',
        'application/pdf',
        Uint8List.fromList([1]),
      );
      uploads.begin('1A', '2A', '3A', ['4A'], [payload]);
      await show('2A');
      await tester.tap(find.text('Saved record attachments'));
      await tester.pumpAndSettle();
      expect(find.text('Uploading'), findsOneWidget);
      await show('2B');
      first.complete({'id': '4A', 'state': 'failed'});
      await tester.pumpAndSettle();
      expect(find.text('synthetic.pdf'), findsNothing);
      await show('2A');
      await tester.tap(find.text('Saved record attachments'));
      await tester.pumpAndSettle();
      expect(find.text('Upload failed'), findsOneWidget);
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(find.text('Attached'), findsOneWidget);
      expect(
        called,
        List.filled(2, '/v1/businesses/2A/records/3A/attachments/4A'),
      );

      session = '1B';
      await show('2A');
      expect(find.text('synthetic.pdf'), findsNothing);
      await uploads.retry(UploadJob('1A', '2A', '3A', '4A', payload));
      expect(called.length, 2);
    },
  );
}
