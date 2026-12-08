import 'dart:io';

import 'package:flutter/material.dart';

import 'blank_module_api.dart';
import 'blank_module_journey.dart';
import 'operator_session.dart';
import 'operator_shell.dart';
import 'operator_workspace.dart';
import 'record_uploads.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  const origin = String.fromEnvironment('OP_API_ORIGIN');
  const googleClient = String.fromEnvironment('OP_GOOGLE_SERVER_CLIENT_ID');
  if (origin.isEmpty) {
    runApp(
      const MaterialApp(
        home: Scaffold(
          body: Center(child: Text('DAILIO API configuration is required.')),
        ),
      ),
    );
    return;
  }
  final client = HttpClient();
  final backend = OperatorApi(
    Uri.parse(origin),
    client,
    const SecureRefreshVault(),
    const NativeGoogleCredential(googleClient),
  );
  final builder = BlankModuleApi(
    Uri.parse(origin),
    backend.accessToken,
    client,
    transport: (businessId, commandId, body, key) async {
      try {
        return await backend.command(businessId, commandId, body, key);
      } on OperatorResponse catch (error) {
        throw BlankModuleRejection(error.status, code: error.code);
      }
    },
  );
  final uploads = RecordUploads(
    () => backend.sessionId,
    backend.uploadAttachment,
  );
  runApp(
    OperatorApp(
      gateway: backend,
      onSessionClosed: uploads.forget,
      workspace: (context, session, onDraftChanged) => Column(
        children: [
          ScopedUploadPanel(
            uploads: uploads,
            session: session,
            business: context.business.id,
          ),
          Expanded(
            child: OperatorWorkspace(
              context: context,
              read: backend.get,
              command: backend.command,
              onDraftChanged: onDraftChanged,
            ),
          ),
        ],
      ),
      builder: (context, session, onDraftChanged) => BlankModuleJourney(
        businessId: context.business.id,
        sessionId: session,
        businessName: context.business.name,
        create: builder.create,
        command: builder.command,
        uploads: uploads,
        onDraftChanged: onDraftChanged,
      ),
    ),
  );
}
