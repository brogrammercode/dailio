import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'operator_session.dart';

typedef OperatorWorkspaceSurface =
    Widget Function(
      OperatorContext business,
      String session,
      ValueChanged<bool> onDraftChanged,
    );

class OperatorApp extends StatefulWidget {
  const OperatorApp({
    super.key,
    required this.gateway,
    this.builder,
    this.workspace,
    this.onSessionClosed,
  });
  final OperatorGateway gateway;
  final OperatorWorkspaceSurface? builder;
  final OperatorWorkspaceSurface? workspace;
  final ValueChanged<String?>? onSessionClosed;

  @override
  State<OperatorApp> createState() => _OperatorAppState();
}

class _OperatorAppState extends State<OperatorApp> {
  Locale? _locale;

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'DAILIO',
    locale: _locale,
    supportedLocales: const [Locale('en'), Locale('hi')],
    localizationsDelegates: GlobalMaterialLocalizations.delegates,
    theme: ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF245B4A)),
      useMaterial3: true,
    ),
    home: _OperatorShell(
      gateway: widget.gateway,
      builder: widget.builder,
      workspace: widget.workspace,
      onSessionClosed: widget.onSessionClosed,
      language: (code) => setState(() => _locale = Locale(code)),
    ),
  );
}

class _OperatorShell extends StatefulWidget {
  const _OperatorShell({
    required this.gateway,
    required this.language,
    this.builder,
    this.workspace,
    this.onSessionClosed,
  });
  final OperatorGateway gateway;
  final ValueChanged<String> language;
  final OperatorWorkspaceSurface? builder;
  final OperatorWorkspaceSurface? workspace;
  final ValueChanged<String?>? onSessionClosed;

  @override
  State<_OperatorShell> createState() => _OperatorShellState();
}

enum _View { restoring, signIn, businesses, business, connectionError }

class _OperatorShellState extends State<_OperatorShell>
    with WidgetsBindingObserver {
  _View _view = _View.restoring;
  List<BusinessSummary> _choices = [];
  String? _next;
  BusinessSummary? _selected;
  OperatorContext? _confirmed;
  int _epoch = 0;
  bool _loading = false;
  bool _stale = false;
  bool _revocationUnconfirmed = false;
  bool _builder = false;
  bool _unsavedDraft = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _authenticate(true);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed &&
        !_loading &&
        _selected != null &&
        widget.gateway.sessionId != null) {
      _open(_selected!, preserve: true);
    }
  }

  bool _current(int epoch) => mounted && epoch == _epoch;

  void _clearContext() {
    _choices = [];
    _next = null;
    _selected = null;
    _confirmed = null;
    _builder = false;
    _stale = false;
    _unsavedDraft = false;
  }

  Future<void> _leaveWorkspace(VoidCallback leave) async {
    final epoch = _epoch;
    if (_unsavedDraft && !await confirmLeavingDraft(context)) return;
    if (!_current(epoch)) return;
    _unsavedDraft = false;
    leave();
  }

  Future<void> _authenticate(bool restore) async {
    final epoch = ++_epoch;
    setState(() {
      _loading = true;
      _error = null;
      _clearContext();
      _view = restore ? _View.restoring : _View.signIn;
    });
    try {
      final authorized = restore
          ? await widget.gateway.restore()
          : await widget.gateway.signIn();
      if (!_current(epoch)) return;
      if (authorized) {
        await _list(epoch);
      } else {
        setState(() => _view = _View.signIn);
      }
    } on Exception {
      if (!_current(epoch)) return;
      setState(() {
        _view = restore ? _View.connectionError : _View.signIn;
        _error = restore ? 'connection' : 'sign-in';
      });
    } finally {
      if (_current(epoch)) setState(() => _loading = false);
    }
  }

  Future<void> _list(int epoch, {String? after}) async {
    final page = await widget.gateway.businesses(after: after);
    if (!_current(epoch)) return;
    setState(() {
      _choices = [if (after != null) ..._choices, ...page.businesses];
      _next = page.next;
      _view = _View.businesses;
    });
  }

  Future<void> _choose() async {
    final epoch = ++_epoch;
    setState(() {
      _clearContext();
      _view = _View.businesses;
      _error = null;
      _loading = true;
    });
    try {
      await _list(epoch);
    } on Exception catch (error) {
      if (_current(epoch)) _failure(error);
    } finally {
      if (_current(epoch)) setState(() => _loading = false);
    }
  }

  Future<void> _more() async {
    final epoch = _epoch;
    final after = _next;
    if (after == null || _loading) return;
    setState(() => _loading = true);
    try {
      await _list(epoch, after: after);
    } on Exception catch (error) {
      if (_current(epoch)) _failure(error);
    } finally {
      if (_current(epoch)) setState(() => _loading = false);
    }
  }

  Future<void> _open(BusinessSummary business, {bool preserve = false}) async {
    final epoch = ++_epoch;
    setState(() {
      _selected = business;
      if (!preserve) _confirmed = null;
      _loading = true;
      _error = null;
      _stale = false;
      _view = _View.business;
      if (!preserve) {
        _unsavedDraft = false;
        _builder = false;
      }
    });
    try {
      final context = await widget.gateway.context(business.id);
      if (!_current(epoch)) return;
      setState(() {
        _selected = context.business;
        _confirmed = context;
        if (!context.navigation.contains('builder')) _builder = false;
      });
    } on Exception catch (error) {
      if (_current(epoch)) _failure(error);
    } finally {
      if (_current(epoch)) setState(() => _loading = false);
    }
  }

  void _failure(Object error) {
    setState(() {
      if (error is OperatorResponse && error.status == 401) {
        _clearContext();
        _view = _View.signIn;
        _error = 'expired';
      } else if (error is OperatorResponse && error.status == 403) {
        _selected = null;
        _confirmed = null;
        _builder = false;
        _view = _View.businesses;
        _error = 'forbidden';
      } else {
        _confirmed = null;
        _builder = false;
        _stale = _selected != null;
        _error = 'connection';
      }
    });
  }

  Future<void> _signOut() async {
    widget.onSessionClosed?.call(widget.gateway.sessionId);
    final epoch = ++_epoch;
    setState(() {
      _clearContext();
      _loading = true;
      _error = null;
      _revocationUnconfirmed = false;
      _view = _View.signIn;
    });
    try {
      await widget.gateway.signOut();
    } on Exception {
      if (_current(epoch)) setState(() => _revocationUnconfirmed = true);
    } finally {
      if (_current(epoch)) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final labels = _Labels(
      Localizations.localeOf(context).languageCode == 'hi',
    );
    final selection = _confirmed;
    final session = widget.gateway.sessionId;
    final isActive =
        _view == _View.business &&
        selection != null &&
        session != null &&
        !_stale;
    final pageBody = _body(labels, isActive, selection, session);
    return Scaffold(
      appBar: AppBar(
        title: Text(_selected?.name ?? 'DAILIO'),
        actions: [
          TextButton(
            onPressed: () => widget.language(labels.hindi ? 'en' : 'hi'),
            child: Text(labels.hindi ? 'English' : 'हिन्दी'),
          ),
          if (session != null)
            IconButton(
              onPressed: _signOut,
              icon: const Icon(Icons.logout),
              tooltip: labels.text('sign-out'),
            ),
        ],
      ),
      body: SafeArea(child: pageBody),
      bottomNavigationBar:
          isActive &&
              !_loading &&
              selection.navigation.contains('builder') &&
              widget.builder != null
          ? NavigationBar(
              selectedIndex: _builder ? 1 : 0,
              onDestinationSelected: (index) {
                if ((index == 1) != _builder) {
                  _leaveWorkspace(() => setState(() => _builder = index == 1));
                }
              },
              destinations: [
                NavigationDestination(
                  icon: const Icon(Icons.home_outlined),
                  label: labels.text('workspace'),
                ),
                NavigationDestination(
                  icon: const Icon(Icons.tune),
                  label: labels.text('builder'),
                ),
              ],
            )
          : null,
    );
  }

  Widget _body(
    _Labels labels,
    bool active,
    OperatorContext? business,
    String? session,
  ) {
    if (active && business != null && session != null) {
      final epoch = _epoch;
      final content =
          (_builder ? widget.builder : widget.workspace)?.call(
            business,
            session,
            (changed) {
              if (_current(epoch)) _unsavedDraft = changed;
            },
          ) ??
          Center(child: Text(labels.text('workspace')));
      return KeyedSubtree(
        key: ValueKey((session, business.business.id, _builder)),
        child: Stack(
          children: [
            Offstage(
              offstage: _loading,
              child: Column(
                children: [
                  Align(
                    alignment: Alignment.centerLeft,
                    child: TextButton(
                      onPressed: () => _leaveWorkspace(_choose),
                      child: Text(labels.text('switch')),
                    ),
                  ),
                  Expanded(child: content),
                ],
              ),
            ),
            if (_loading) const Center(child: CircularProgressIndicator()),
          ],
        ),
      );
    }

    if (_loading) return const Center(child: CircularProgressIndicator());
    final selected = _selected;
    final firstPage = _view == _View.businesses;
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        if (_error case final error?)
          Semantics(liveRegion: true, child: Text(labels.text(error))),
        if (_revocationUnconfirmed) Text(labels.text('logout-offline')),
        if (_view == _View.signIn)
          FilledButton(
            onPressed: () => _authenticate(false),
            child: Text(labels.text('google')),
          ),
        if (_view == _View.connectionError)
          FilledButton(
            onPressed: () => _authenticate(true),
            child: Text(labels.text('retry')),
          ),
        if (firstPage) ...[
          Text(labels.text('choose')),
          for (final business in _choices)
            ListTile(title: Text(business.name), onTap: () => _open(business)),
          if (_choices.isEmpty && _error == null) Text(labels.text('empty')),
          if (_next != null)
            TextButton(onPressed: _more, child: Text(labels.text('more'))),
          if (_error != null)
            TextButton(onPressed: _choose, child: Text(labels.text('retry'))),
        ],
        if (_stale && selected != null) ...[
          Text(labels.text('stale')),
          FilledButton(
            onPressed: () => _open(selected, preserve: true),
            child: Text(labels.text('retry')),
          ),
          TextButton(onPressed: _choose, child: Text(labels.text('switch'))),
        ],
      ],
    );
  }
}

Future<bool> confirmLeavingDraft(BuildContext context) async {
  final hindi = Localizations.localeOf(context).languageCode == 'hi';
  return await showDialog<bool>(
        context: context,
        builder: (dialog) => AlertDialog(
          title: Text(
            hindi ? 'बिना सहेजे बदलाव छोड़ें?' : 'Discard unsaved edits?',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialog).pop(false),
              child: Text(hindi ? 'संपादन जारी रखें' : 'Keep editing'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(dialog).pop(true),
              child: Text(hindi ? 'बदलाव छोड़ें' : 'Discard edits'),
            ),
          ],
        ),
      ) ??
      false;
}

class _Labels {
  const _Labels(this.hindi);
  final bool hindi;
  static const _text = <String, (String, String)>{
    'google': ('Sign in with Google', 'Google से साइन इन करें'),
    'sign-out': ('Sign out', 'साइन आउट करें'),
    'retry': ('Retry', 'फिर से कोशिश करें'),
    'choose': ('Choose a Business', 'बिज़नेस चुनें'),
    'switch': ('Switch Business', 'बिज़नेस बदलें'),
    'workspace': ('Workspace', 'कार्यस्थल'),
    'builder': ('Module builder', 'मॉड्यूल बिल्डर'),
    'more': ('More Businesses', 'और बिज़नेस'),
    'empty': ('No active Businesses.', 'कोई सक्रिय बिज़नेस नहीं है।'),
    'connection': ('Connection unavailable.', 'कनेक्शन उपलब्ध नहीं है।'),
    'sign-in': (
      'Google sign-in could not be completed.',
      'Google साइन इन पूरा नहीं हो सका।',
    ),
    'expired': (
      'Your session ended. Sign in again.',
      'सत्र समाप्त हो गया। फिर से साइन इन करें।',
    ),
    'forbidden': (
      'You no longer have access to this Business.',
      'अब आपके पास इस बिज़नेस की अनुमति नहीं है।',
    ),
    'stale': (
      'Offline summary. Actions are unavailable until reconnected.',
      'ऑफ़लाइन सारांश। कनेक्शन लौटने तक कार्रवाइयाँ उपलब्ध नहीं हैं।',
    ),
    'logout-offline': (
      'Signed out on this device. Server sign-out could not be confirmed.',
      'इस डिवाइस से साइन आउट हो गया। सर्वर साइन आउट की पुष्टि नहीं हुई।',
    ),
  };
  String text(String key) => hindi ? _text[key]!.$2 : _text[key]!.$1;
}
