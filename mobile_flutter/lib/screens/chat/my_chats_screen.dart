import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../core/localization/app_localizations.dart';
import '../../core/utils/formatters.dart';
import '../../cubits/inbox_cubit.dart';
import '../../models/models.dart';
import '../../theme/app_theme.dart';
import '../widgets/common_widgets.dart';
import 'chat_room_screen.dart';

class MyChatsScreen extends StatefulWidget {
  const MyChatsScreen({
    super.key,
    required this.currentUser,
  });

  final ProfileModel currentUser;

  @override
  State<MyChatsScreen> createState() => _MyChatsScreenState();
}

class _MyChatsScreenState extends State<MyChatsScreen> {
  @override
  void initState() {
    super.initState();
    context.read<InboxCubit>().startForUser(widget.currentUser.id);
  }

  Color _statusColor(ConversationStatus status) {
    switch (status) {
      case ConversationStatus.active:
        return AppTheme.success;
      case ConversationStatus.paused:
        return AppTheme.warning;
      case ConversationStatus.closedByAdmin:
        return AppTheme.danger;
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Scaffold(
      appBar: AppBar(
        title: BlocBuilder<InboxCubit, InboxState>(
          builder: (context, inbox) {
            return Row(
              children: [
                Text(
                  s.navChats,
                  style: const TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                if (inbox.totalUnread > 0) ...[
                  const SizedBox(width: 8),
                  UnreadBadge(count: inbox.totalUnread),
                ],
              ],
            );
          },
        ),
        actions: const [QuickPreferenceActions()],
      ),
      body: BlocBuilder<InboxCubit, InboxState>(
        builder: (context, state) {
          return RefreshIndicator(
            onRefresh: () => context.read<InboxCubit>().refresh(),
            child: _buildContent(context, state, s, isDark),
          );
        },
      ),
    );
  }

  Widget _buildContent(
    BuildContext context,
    InboxState state,
    AppStrings s,
    bool isDark,
  ) {
    if (state.loading && state.conversations.isEmpty) {
      return const ArkanShimmerList(itemHeight: 88);
    }

    if (state.error != null && state.conversations.isEmpty) {
      return ListView(
        padding: const EdgeInsets.all(16),
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          ErrorBanner(
            message: state.error!,
            onRetry: () => context.read<InboxCubit>().refresh(),
          ),
        ],
      );
    }

    if (state.conversations.isEmpty) {
      return ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          SizedBox(
            height: 360,
            child: EmptyStateCard(
              icon: Icons.forum_outlined,
              title: s.tr('لا توجد محادثات بعد', 'No conversations yet'),
              subtitle: s.tr(
                'افتح أي عقار واضغط على «تواصل مع المالك» لبدء محادثة آمنة ومراقبة.',
                'Open any listing and tap "Chat with Owner" to start a monitored conversation.',
              ),
            ),
          ),
        ],
      );
    }

    return ListView.separated(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
      physics: const AlwaysScrollableScrollPhysics(),
      itemCount: state.conversations.length + (state.error != null ? 1 : 0),
      separatorBuilder: (_, __) => const SizedBox(height: 10),
      itemBuilder: (context, index) {
        if (state.error != null && index == 0) {
          return ErrorBanner(
            message: state.error!,
            onRetry: () => context.read<InboxCubit>().refresh(),
            margin: EdgeInsets.zero,
          );
        }

        final conv = state.conversations[state.error != null ? index - 1 : index];
        final unread = state.unreadFor(conv.id);
        final isBuyer = conv.buyerId == widget.currentUser.id;
        final otherName = isBuyer
            ? (conv.counterpartyName ??
                (conv.counterpartyType == 'broker'
                    ? s.tr('الوسيط العقاري', 'Broker')
                    : s.tr('مالك العقار', 'Owner')))
            : (conv.buyerName ?? s.tr('مشتري', 'Buyer'));

        return ArkanSurfaceCard(
          borderColor: unread > 0
              ? AppTheme.danger.withValues(alpha: 0.5)
              : null,
          onTap: () async {
            await Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => ChatRoomScreen(
                  conversation: conv,
                  currentUser: widget.currentUser,
                ),
              ),
            );
            if (!mounted) return;
            context.read<InboxCubit>().refresh(silent: true);
          },
          child: Row(
            children: [
              Stack(
                clipBehavior: Clip.none,
                children: [
                  CircleAvatar(
                    radius: 24,
                    backgroundColor: AppTheme.teal500.withValues(alpha: 0.16),
                    child: Text(
                      AppFormatters.initials(otherName),
                      style: const TextStyle(
                        color: AppTheme.teal500,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                  if (unread > 0)
                    const PositionedDirectional(
                      top: -1,
                      end: -1,
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          color: AppTheme.danger,
                          shape: BoxShape.circle,
                        ),
                        child: SizedBox(width: 11, height: 11),
                      ),
                    ),
                ],
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            otherName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight:
                                  unread > 0 ? FontWeight.w900 : FontWeight.w700,
                            ),
                          ),
                        ),
                        const SizedBox(width: 6),
                        Text(
                          AppFormatters.formatRelativeTime(
                            conv.lastMessageAt,
                            isArabic: s.isArabic,
                          ),
                          style: TextStyle(
                            fontSize: 11,
                            color: unread > 0
                                ? AppTheme.danger
                                : (isDark
                                    ? Colors.white54
                                    : const Color(0xFF64748B)),
                            fontWeight:
                                unread > 0 ? FontWeight.w700 : FontWeight.w500,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(
                      conv.propertyTitle ?? s.tr('عقار مدرج', 'Listed Property'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 12,
                        color:
                            isDark ? Colors.white70 : const Color(0xFF475569),
                      ),
                    ),
                    const SizedBox(height: 6),
                    Row(
                      children: [
                        StatusPill(
                          label: EnumMappers.conversationStatusLabel(
                            conv.status,
                            isArabic: s.isArabic,
                          ),
                          color: _statusColor(conv.status),
                        ),
                        if (conv.hasViolation) ...[
                          const SizedBox(width: 6),
                          StatusPill(
                            label: s.tr('تنبيه', 'Flagged'),
                            color: AppTheme.danger,
                            icon: Icons.warning_amber_rounded,
                          ),
                        ],
                        const Spacer(),
                        if (unread > 0) UnreadBadge(count: unread, compact: true),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}
