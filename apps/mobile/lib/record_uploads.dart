import 'dart:async';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';

import 'operator_session.dart';

const _limit = 3 * 1024 * 1024;
const _mediaTypes = {
  'jpg': 'image/jpeg',
  'jpeg': 'image/jpeg',
  'png': 'image/png',
  'webp': 'image/webp',
  'pdf': 'application/pdf',
  'csv': 'text/csv',
  'xls': 'application/vnd.ms-excel',
  'xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'docx':
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

class LocalAttachment {
  LocalAttachment(this.name, this.mime, this.bytes)
    : digest = sha256.convert(bytes).toString();
  final String name;
  final String mime;
  final Uint8List bytes;
  final String digest;
  Map<String, Object> get declaration => {
    'mime': mime,
    'bytes': bytes.length,
    'digest': digest,
  };
}

Future<List<LocalAttachment>> pickRecordAttachments() async {
  final types = XTypeGroup(
    label: 'Documents and images',
    extensions: _mediaTypes.keys.toList(),
    uniformTypeIdentifiers: const ['public.image', 'public.data'],
  );
  final selected = await openFiles(acceptedTypeGroups: [types]);
  if (selected.length > 4) throw const FormatException('Too many attachments');
  final result = <LocalAttachment>[];
  for (final file in selected) {
    final mime = _mediaTypes[file.name.split('.').last.toLowerCase()];
    final size = await file.length();
    if (mime == null || size < 1 || size > _limit)
      throw const FormatException('Unsupported attachment');
    final content = await file.readAsBytes();
    if (content.length != size)
      throw const FormatException('Attachment changed');
    result.add(LocalAttachment(file.name, mime, content));
  }
  return result;
}

typedef AttachmentPut =
    Future<Map<String, Object?>> Function(String path, List<int> bytes);

class UploadJob {
  UploadJob(
    this.session,
    this.business,
    this.record,
    this.id,
    LocalAttachment file,
  ) : name = file.name,
      _file = file;
  final String session;
  final String business;
  final String record;
  final String id;
  final String name;
  LocalAttachment? _file;
  String state = 'uploading';
  bool _sending = false;
  bool get canRetry =>
      !_sending &&
      _file != null &&
      (state == 'failed' || state == 'quarantined');
}

class RecordUploads extends ChangeNotifier {
  RecordUploads(this.session, this.put);
  final String? Function() session;
  final AttachmentPut put;
  final _jobs = <(String, String, String, String), UploadJob>{};

  List<UploadJob> forBusiness(String sessionId, String businessId) =>
      session() != sessionId
      ? []
      : _jobs.values
            .where(
              (item) =>
                  item.session == sessionId && item.business == businessId,
            )
            .toList();

  void forget(String? sessionId) {
    _jobs.removeWhere((_, job) => job.session == sessionId);
    notifyListeners();
  }

  void begin(
    String sessionId,
    String business,
    String record,
    List<String> ids,
    List<LocalAttachment> files,
  ) {
    if (session() != sessionId) return;
    if (ids.length != files.length)
      throw const FormatException('Invalid attachment receipt');
    for (var index = 0; index < ids.length; index++) {
      final id = ids[index];
      final key = (sessionId, business, record, id);
      if (_jobs.containsKey(key)) continue;
      final job = UploadJob(sessionId, business, record, id, files[index]);
      _jobs[key] = job;
      unawaited(retry(job));
    }
  }

  Future<void> retry(UploadJob job) async {
    final file = job._file;
    if (session() != job.session || file == null || job._sending) return;
    job._sending = true;
    job.state = 'uploading';
    notifyListeners();
    try {
      final result = await put(
        '/v1/businesses/${job.business}/records/${job.record}/attachments/${job.id}',
        file.bytes,
      );
      final state = result['state'];
      if (result['id'] != job.id ||
          !const {'ready', 'rejected', 'quarantined', 'failed'}.contains(state))
        throw const FormatException('Invalid attachment state');
      job.state = state as String;
      if (state == 'ready' || state == 'rejected') job._file = null;
    } on OperatorResponse catch (error) {
      if (error.status == 403 || error.status == 401) {
        job.state = 'unavailable';
        job._file = null;
      } else {
        job.state = 'failed';
      }
    } on Exception {
      job.state = 'failed';
    } finally {
      job._sending = false;
      if (session() != job.session) job._file = null;
      notifyListeners();
    }
  }
}

String mediaLabel(BuildContext context, String key) {
  const copy = {
    'pick': ('Choose attachments', 'अटैचमेंट चुनें'),
    'invalid': (
      'Choose up to four supported files, each up to 3 MB.',
      'चार तक समर्थित फ़ाइलें चुनें, हर फ़ाइल 3 एमबी तक।',
    ),
    'files': ('Saved record attachments', 'सहेजे गए रिकॉर्ड के अटैचमेंट'),
    'uploading': ('Uploading', 'अपलोड हो रहा है'),
    'ready': ('Attached', 'अटैच हो गया'),
    'failed': ('Upload failed', 'अपलोड विफल रहा'),
    'quarantined': ('Inspection pending', 'जाँच बाकी है'),
    'rejected': ('File rejected', 'फ़ाइल अस्वीकृत'),
    'unavailable': ('Access unavailable', 'एक्सेस उपलब्ध नहीं है'),
    'retry': ('Retry', 'फिर कोशिश करें'),
  };
  final value = copy[key]!;
  return Localizations.localeOf(context).languageCode == 'hi'
      ? value.$2
      : value.$1;
}

class ScopedUploadPanel extends StatelessWidget {
  const ScopedUploadPanel({
    super.key,
    required this.uploads,
    required this.session,
    required this.business,
  });
  final RecordUploads uploads;
  final String session;
  final String business;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: uploads,
    builder: (context, _) {
      final jobs = uploads.forBusiness(session, business);
      if (jobs.isEmpty) return const SizedBox.shrink();
      return ExpansionTile(
        title: Text(mediaLabel(context, 'files')),
        children: [
          for (final job in jobs)
            ListTile(
              title: Text(job.name),
              subtitle: Semantics(
                liveRegion: true,
                child: Text(mediaLabel(context, job.state)),
              ),
              trailing: job.canRetry
                  ? TextButton(
                      onPressed: () => uploads.retry(job),
                      child: Text(mediaLabel(context, 'retry')),
                    )
                  : null,
            ),
        ],
      );
    },
  );
}
