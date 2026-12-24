import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../core/config/supabase_config.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/utils/error_formatter.dart';
import '../../core/utils/formatters.dart';
import '../../cubits/admin_cubit.dart';
import '../../cubits/inbox_cubit.dart';
import '../../models/models.dart';
import '../../services/arkan_repository.dart';
import '../../theme/app_theme.dart';
import '../widgets/common_widgets.dart';

class ChatRoomScreen extends StatefulWidget {
  const ChatRoomScreen({
    super.key,
    required this.conversation,
    required this.currentUser,
    this.isAdminMonitor = false,
  });

  final ConversationModel conversation;
  final ProfileModel currentUser;
  final bool isAdminMonitor;

  @override
  State<ChatRoomScreen> createState() => _ChatRoomScreenState();
}

class _ChatRoomScreenState extends State<ChatRoomScreen> {
  final _msgCtrl = TextEditingController();
  final _scrollCtrl = ScrollController();

  late ConversationModel _conversation;
  List<ChatMessageModel> _messages = [];
  RealtimeChannel? _channel;
  bool _loading = true;
  bool _sending = false;
  bool _updatingStatus = false;
  String? _error;
  List<String> _antiLeakReasons = [];
  InboxCubit? _inboxCubit;

  @override
  void initState() {
    super.initState();
    _conversation = widget.conversation;
    if (!widget.isAdminMonitor) {
      _inboxCubit = context.read<InboxCubit>();
      _inboxCubit?.setActiveConversation(_conversation.id);
      _inboxCubit?.markConversationRead(
        _conversation.id,
        upTo: _conversation.lastMessageAt,
      );
    }
    _loadMessages();
    _subscribe();
  }

  @override
  void dispose() {
    if (!widget.isAdminMonitor) {
      _inboxCubit?.setActiveConversation(null);
    }
    final ch = _channel;
    if (ch != null) {
      SupabaseConfig.client.removeChannel(ch);
    }
    _msgCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  void _subscribe() {
    final repo = context.read<ArkanRepository>();
    _channel = repo.subscribeConversationMessages(
      conversationId: _conversation.id,
      onMessageInsert: (msg) {
        if (!mounted) return;
        if (_messages.any((m) => m.id == msg.id)) return;
        setState(() {
          _messages = [..._messages, msg];
        });
        if (!widget.isAdminMonitor && msg.senderId != widget.currentUser.id) {
          _inboxCubit?.markConversationRead(
            _conversation.id,
            upTo: msg.createdAt,
          );
        }
        _scrollToBottom();
      },
      onConversationUpdate: (updated) {
        if (!mounted) return;
        setState(() {
          _conversation = _conversation.copyWith(
            status: updated.status,
            adminJoined: updated.adminJoined,
            hasViolation: updated.hasViolation,
          );
        });
      },
    );
  }

  Future<void> _loadMessages() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final repo = context.read<ArkanRepository>();
      final msgs = await repo.fetchMessages(_conversation.id);
      if (!mounted) return;
      setState(() {
        _messages = msgs;
        _loading = false;
      });
      if (!widget.isAdminMonitor && msgs.isNotEmpty) {
        _inboxCubit?.markConversationRead(
          _conversation.id,
          upTo: msgs.last.createdAt,
        );
      }
      _scrollToBottom();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = formatSupabaseError(e);
      });
    }
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!_scrollCtrl.hasClients) return;
      _scrollCtrl.animateTo(
        _scrollCtrl.position.maxScrollExtent,
        duration: const Duration(milliseconds: 220),
        curve: Curves.easeOut,
      );
    });
  }

  String _resolveSenderRole() {
    if (widget.isAdminMonitor || widget.currentUser.isAdmin) return 'admin';
    if (widget.currentUser.id == _conversation.buyerId) return 'buyer';
    return _conversation.counterpartyType == 'broker' ? 'broker' : 'owner';
  }

  Future<void> _send() async {
    final s = AppStrings.of(context);
    final text = _msgCtrl.text.trim();
    if (text.isEmpty || _sending) return;

    if (!widget.isAdminMonitor &&
        _conversation.status != ConversationStatus.active) {
      return;
    }

    setState(() {
      _sending = true;
      _error = null;
      _antiLeakReasons = [];
    });

    try {
      final repo = context.read<ArkanRepository>();
      final result = await repo.sendMessage(
        conversationId: _conversation.id,
        senderRole: _resolveSenderRole(),
        body: text,
        isArabic: s.isArabic,
      );

      if (!mounted) return;
      if (result.blocked) {
        setState(() {
          _sending = false;
          _antiLeakReasons = result.reasons;
        });
        return;
      }

      _msgCtrl.clear();
      final sentMsg = result.message;
      if (sentMsg != null && !_messages.any((m) => m.id == sentMsg.id)) {
        setState(() {
          _messages = [..._messages, sentMsg];
        });
      }
      setState(() => _sending = false);
      _scrollToBottom();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _sending = false;
        _error = formatSupabaseError(e);
      });
    }
  }

  Future<void> _adminUpdateStatus(ConversationStatus next) async {
    final s = AppStrings.of(context);
    setState(() => _updatingStatus = true);
    final res = await context.read<AdminCubit>().updateConversationStatus(
          conversationId: _conversation.id,
          status: next,
        );
    if (!mounted) return;
    setState(() {
      _updatingStatus = false;
      if (res.error != null) {
        _error = res.error;
      } else if (res.updated != null) {
        _conversation = _conversation.copyWith(status: res.updated!.status);
      }
    });
    if (res.error == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            next == ConversationStatus.active
                ? s.tr('تمت إعادة فتح المحادثة.', 'Conversation reopened.')
                : next == ConversationStatus.paused
                    ? s.tr('تم إيقاف المحادثة مؤقتاً.', 'Conversation paused.')
                    : s.tr('تم إغلاق المحادثة.', 'Conversation closed.'),
          ),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final isClosed = _conversation.status == ConversationStatus.closedByAdmin;
    final isPaused = _conversation.status == ConversationStatus.paused;
    final inputDisabled =
        !widget.isAdminMonitor && (isClosed || isPaused || widget.currentUser.isBanned);

    final statusColor = isClosed
        ? AppTheme.danger
        : (isPaused ? AppTheme.warning : AppTheme.success);

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              _conversation.propertyTitle ?? s.tr('محادثة أركان', 'Arkan Chat'),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
            ),
            Text(
              widget.isAdminMonitor
                  ? '${_conversation.buyerName ?? s.tr('مشتري', 'Buyer')} ↔ ${_conversation.counterpartyName ?? s.tr('المالك', 'Owner')}'
                  : EnumMappers.conversationStatusLabel(
                      _conversation.status,
                      isArabic: s.isArabic,
                    ),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 11.5, color: statusColor),
            ),
          ],
        ),
        actions: [
          if (widget.isAdminMonitor)
            IconButton(
              tooltip: s.tr('تحديث', 'Refresh'),
              onPressed: _loadMessages,
              icon: const Icon(Icons.refresh_rounded),
            ),
        ],
      ),
      body: Column(
        children: [
          if (widget.isAdminMonitor)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: isDark
                    ? AppTheme.darkSurface
                    : Colors.white.withValues(alpha: 0.9),
                border: Border(
                  bottom: BorderSide(color: Theme.of(context).dividerColor),
                ),
              ),
              child: Row(
                children: [
                  StatusPill(
                    label: EnumMappers.conversationStatusLabel(
                      _conversation.status,
                      isArabic: s.isArabic,
                    ),
                    color: statusColor,
                  ),
                  const Spacer(),
                  if (isClosed)
                    ElevatedButton.icon(
                      onPressed: _updatingStatus
                          ? null
                          : () => _adminUpdateStatus(ConversationStatus.active),
                      icon: const Icon(Icons.lock_open_rounded, size: 16),
                      label: Text(s.reopenChat),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppTheme.success,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 8,
                        ),
                      ),
                    )
                  else ...[
                    OutlinedButton.icon(
                      onPressed: _updatingStatus
                          ? null
                          : () => _adminUpdateStatus(
                                isPaused
                                    ? ConversationStatus.active
                                    : ConversationStatus.paused,
                              ),
                      icon: Icon(
                        isPaused
                            ? Icons.play_arrow_rounded
                            : Icons.pause_rounded,
                        size: 16,
                      ),
                      label: Text(isPaused ? s.resumeChat : s.pauseChat),
                      style: OutlinedButton.styleFrom(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 6,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    ElevatedButton.icon(
                      onPressed: _updatingStatus
                          ? null
                          : () => _adminUpdateStatus(
                                ConversationStatus.closedByAdmin,
                              ),
                      icon: const Icon(Icons.lock_outline_rounded, size: 16),
                      label: Text(s.closeChat),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppTheme.danger,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 8,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            )
          else
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              color: isClosed
                  ? AppTheme.danger.withValues(alpha: 0.14)
                  : isPaused
                      ? AppTheme.warning.withValues(alpha: 0.14)
                      : AppTheme.teal500.withValues(alpha: 0.1),
              child: Text(
                isClosed
                    ? s.chatClosedBanner
                    : isPaused
                        ? s.chatPausedBanner
                        : s.chatMonitoredNotice,
                style: TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w600,
                  color: isClosed
                      ? AppTheme.danger
                      : (isPaused ? AppTheme.warning : AppTheme.teal500),
                ),
              ),
            ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
              child: ErrorBanner(
                message: _error!,
                onRetry: _loadMessages,
                margin: EdgeInsets.zero,
              ),
            ),
          if (_antiLeakReasons.isNotEmpty)
            Container(
              margin: const EdgeInsets.fromLTRB(12, 8, 12, 0),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: AppTheme.warning.withValues(alpha: 0.15),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: AppTheme.warning.withValues(alpha: 0.45),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(
                        Icons.shield_outlined,
                        size: 16,
                        color: AppTheme.warning,
                      ),
                      const SizedBox(width: 6),
                      Text(
                        s.tr(
                          'تم حجب الرسالة بواسطة نظام الحماية:',
                          'Message blocked by Anti-Leak protection:',
                        ),
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w800,
                          color: AppTheme.warning,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  ..._antiLeakReasons.map(
                    (r) => Text(
                      '• $r',
                      style: const TextStyle(fontSize: 11.5),
                    ),
                  ),
                ],
              ),
            ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _messages.isEmpty
                    ? EmptyStateCard(
                        icon: Icons.chat_outlined,
                        title: s.tr('ابدأ المحادثة الآن', 'Start the conversation'),
                        subtitle: s.tr(
                          'جميع الرسائل محفوظة ومراقبة لحماية حقوق الطرفين.',
                          'All messages are logged and monitored to protect both parties.',
                        ),
                      )
                    : ListView.builder(
                        controller: _scrollCtrl,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 12,
                        ),
                        itemCount: _messages.length,
                        itemBuilder: (_, i) {
                          final msg = _messages[i];
                          final isMe = msg.senderId == widget.currentUser.id;
                          final isAdminMsg = msg.senderRole == 'admin';
                          return _MessageBubble(
                            message: msg,
                            isMe: isMe,
                            isAdminMessage: isAdminMsg,
                            isArabic: s.isArabic,
                          );
                        },
                      ),
          ),
          SafeArea(
            child: Container(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
              decoration: BoxDecoration(
                color: isDark ? AppTheme.darkSurface : Colors.white,
                border: Border(
                  top: BorderSide(color: Theme.of(context).dividerColor),
                ),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _msgCtrl,
                      enabled: !inputDisabled && !_sending,
                      minLines: 1,
                      maxLines: 4,
                      textInputAction: TextInputAction.send,
                      onSubmitted: (_) => _send(),
                      decoration: InputDecoration(
                        hintText: inputDisabled
                            ? s.tr(
                                'الإرسال غير متاح حالياً',
                                'Messaging is disabled',
                              )
                            : s.tr('اكتب رسالتك...', 'Type a message...'),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton.filled(
                    onPressed: inputDisabled || _sending ? null : _send,
                    style: IconButton.styleFrom(
                      backgroundColor: AppTheme.teal600,
                      foregroundColor: Colors.white,
                      minimumSize: const Size(48, 48),
                    ),
                    icon: _sending
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : const Icon(Icons.send_rounded, size: 20),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _MessageBubble extends StatelessWidget {
  const _MessageBubble({
    required this.message,
    required this.isMe,
    required this.isAdminMessage,
    required this.isArabic,
  });

  final ChatMessageModel message;
  final bool isMe;
  final bool isAdminMessage;
  final bool isArabic;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final align =
        isMe ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart;

    final Color bg;
    final Color fg;
    if (isAdminMessage) {
      bg = const Color(0xFF0EA5E9).withValues(alpha: isDark ? 0.25 : 0.14);
      fg = isDark ? Colors.white : const Color(0xFF0C4A6E);
    } else if (isMe) {
      bg = AppTheme.teal600;
      fg = Colors.white;
    } else {
      bg = isDark ? const Color(0xFF1E293B) : Colors.white;
      fg = isDark ? Colors.white : const Color(0xFF0F172A);
    }

    return Align(
      alignment: align,
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: 4),
        constraints: BoxConstraints(
          maxWidth: MediaQuery.of(context).size.width * 0.78,
        ),
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 9),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(16),
          border: isAdminMessage
              ? Border.all(
                  color: const Color(0xFF0EA5E9).withValues(alpha: 0.45),
                )
              : null,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (isAdminMessage) ...[
              Text(
                isArabic ? 'رسالة من الإدارة' : 'Admin Message',
                style: const TextStyle(
                  fontSize: 10,
                  fontWeight: FontWeight.w800,
                  color: Color(0xFF0EA5E9),
                ),
              ),
              const SizedBox(height: 2),
            ],
            Text(
              message.body,
              style: TextStyle(color: fg, fontSize: 13.5, height: 1.4),
            ),
            const SizedBox(height: 4),
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  AppFormatters.formatRelativeTime(
                    message.createdAt,
                    isArabic: isArabic,
                  ),
                  style: TextStyle(
                    fontSize: 10,
                    color: fg.withValues(alpha: 0.7),
                  ),
                ),
                if (message.isFlagged) ...[
                  const SizedBox(width: 6),
                  const Icon(
                    Icons.warning_amber_rounded,
                    size: 13,
                    color: AppTheme.warning,
                  ),
                ],
              ],
            ),
          ],
        ),
      ),
    );
  }
}
