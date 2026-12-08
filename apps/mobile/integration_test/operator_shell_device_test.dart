import 'package:dailio_operator/operator_session.dart';
import 'package:dailio_operator/operator_shell.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';

class DeviceFixture implements OperatorGateway {
  bool signedIn = true;
  bool offline = false;
  bool restrictFirst = false;

  @override
  String? get sessionId => signedIn ? '1A' : null;
  @override
  Future<bool> restore() async => signedIn;
  @override
  Future<bool> signIn() async => signedIn = true;
  @override
  Future<void> signOut() async {
    signedIn = false;
  }

  @override
  Future<BusinessPage> businesses({String? after}) async => const BusinessPage([
    BusinessSummary('2A', 'Training Cafe'),
    BusinessSummary('2B', 'Staff Workshop'),
  ], null);
  @override
  Future<OperatorContext> context(String id) async {
    if (offline) throw const OperatorResponse(503);
    return id == '2A'
        ? OperatorContext(const BusinessSummary('2A', 'Training Cafe'), {
            'workspace',
            if (!restrictFirst) 'builder',
          })
        : const OperatorContext(BusinessSummary('2B', 'Staff Workshop'), {
            'workspace',
          });
  }
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('Android vault and nonce bridge reject missing configuration', (
    tester,
  ) async {
    const vault = SecureRefreshVault();
    final token = List.filled(43, 'A').join();
    await tester.runAsync(() async {
      try {
        await vault.replace(token);
        expect(await vault.read(), token);
        await expectLater(
          const MethodChannel('app.dailio/google').invokeMethod<dynamic>(
            'credential',
            {'clientId': '', 'nonce': 'synthetic'},
          ),
          throwsA(
            isA<PlatformException>().having(
              (error) => error.code,
              'code',
              'google-unavailable',
            ),
          ),
        );
      } finally {
        await vault.replace(null);
      }
      expect(await vault.read(), isNull);
    });
  });

  testWidgets(
    'Android shell clears Business state on switching and hides stale actions',
    (tester) async {
      final api = DeviceFixture();
      await tester.pumpWidget(
        OperatorApp(
          gateway: api,
          builder: (context, session, _) =>
              Text('Draft only for ${context.business.id}'),
          workspace: (context, session, dirty) => TextButton(
            onPressed: () => dirty(true),
            child: const Text('Edit a local draft'),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Training Cafe'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Module builder'));
      await tester.pumpAndSettle();
      expect(find.text('Draft only for 2A'), findsOneWidget);
      api.offline = true;
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      expect(find.textContaining('Offline summary'), findsOneWidget);
      expect(find.text('Draft only for 2A'), findsNothing);
      expect(find.text('Module builder'), findsNothing);

      api.offline = false;
      api.restrictFirst = true;
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(find.text('Module builder'), findsNothing);
      await tester.tap(find.text('Edit a local draft'));
      await tester.tap(find.text('Switch Business'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Keep editing'));
      await tester.pumpAndSettle();
      expect(find.text('Training Cafe'), findsOneWidget);
      await tester.tap(find.text('Switch Business'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Discard edits'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Staff Workshop'));
      await tester.pumpAndSettle();
      expect(find.text('Training Cafe'), findsNothing);
      expect(find.text('Staff Workshop'), findsOneWidget);
      await tester.tap(find.text('हिन्दी'));
      await tester.pumpAndSettle();
      expect(find.text('बिज़नेस बदलें'), findsOneWidget);
      await tester.tap(find.byTooltip('साइन आउट करें'));
      await tester.pumpAndSettle();
      expect(find.text('Staff Workshop'), findsNothing);
      expect(find.text('Google से साइन इन करें'), findsOneWidget);
    },
  );
}
