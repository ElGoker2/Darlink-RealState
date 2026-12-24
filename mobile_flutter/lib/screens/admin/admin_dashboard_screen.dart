import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../core/localization/app_localizations.dart';
import '../../core/utils/formatters.dart';
import '../../cubits/admin_cubit.dart';
import '../../cubits/auth_cubit.dart';
import '../../models/models.dart';
import '../../theme/app_theme.dart';
import '../chat/chat_room_screen.dart';
import '../widgets/common_widgets.dart';

class AdminDashboardScreen extends StatefulWidget {
  const AdminDashboardScreen({
    super.key,
    required this.currentUser,
  });

  final ProfileModel currentUser;

  @override
  State<AdminDashboardScreen> createState() => _AdminDashboardScreenState();
}

class _AdminDashboardScreenState extends State<AdminDashboardScreen> {
  int _tabIndex = 0;

  @override
  void initState() {
    super.initState();
    context.read<AdminCubit>().refreshAll();
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);

    return BlocBuilder<AdminCubit, AdminState>(
      builder: (context, state) {
        final pages = [
          _ReviewQueueTab(state: state),
          _ChatsMonitorTab(state: state, currentUser: widget.currentUser),
          _AlertsTab(state: state),
          _SupportTicketsTab(state: state),
        ];

        final titles = [
          s.tr('مراجعة العقارات', 'Property Queue'),
          s.tr('مراقبة المحادثات', 'Chats Monitor'),
          s.tr('الإشعارات', 'Notifications'),
          s.tr('تذاكر الدعم', 'Support Tickets'),
        ];

        return Scaffold(
          appBar: AppBar(
            title: Row(
              children: [
                const ArkanBrandMark(size: 32),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        s.adminConsole,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      Text(
                        titles[_tabIndex],
                        style: const TextStyle(
                          fontSize: 11,
                          color: AppTheme.teal500,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            actions: [
              IconButton(
                tooltip: s.tr('تحديث', 'Refresh'),
                onPressed: () => context.read<AdminCubit>().refreshAll(),
                icon: const Icon(Icons.refresh_rounded),
              ),
              const QuickPreferenceActions(),
              IconButton(
                tooltip: s.signOut,
                onPressed: () => context.read<AuthCubit>().signOut(),
                icon: const Icon(Icons.logout_rounded, color: AppTheme.danger),
              ),
            ],
          ),
          body: IndexedStack(
            index: _tabIndex,
            children: pages,
          ),
          bottomNavigationBar: NavigationBar(
            selectedIndex: _tabIndex,
            onDestinationSelected: (i) => setState(() => _tabIndex = i),
            destinations: [
              NavigationDestination(
                icon: Badge(
                  isLabelVisible: state.pendingPropertiesCount > 0,
                  label: Text('${state.pendingPropertiesCount}'),
                  child: const Icon(Icons.fact_check_outlined),
                ),
                selectedIcon: Badge(
                  isLabelVisible: state.pendingPropertiesCount > 0,
                  label: Text('${state.pendingPropertiesCount}'),
                  child: const Icon(Icons.fact_check_rounded),
                ),
                label: s.navAdminQueue,
              ),
              NavigationDestination(
                icon: const Icon(Icons.monitor_heart_outlined),
                selectedIcon: const Icon(Icons.monitor_heart_rounded),
                label: s.navAdminChats,
              ),
              NavigationDestination(
                icon: Badge(
                  isLabelVisible: state.unreadNotificationsCount > 0,
                  label: Text('${state.unreadNotificationsCount}'),
                  child: const Icon(Icons.notifications_outlined),
                ),
                selectedIcon: Badge(
                  isLabelVisible: state.unreadNotificationsCount > 0,
                  label: Text('${state.unreadNotificationsCount}'),
                  child: const Icon(Icons.notifications_rounded),
                ),
                label: s.navAdminAlerts,
              ),
              NavigationDestination(
                icon: Badge(
                  isLabelVisible: state.openTicketsCount > 0,
                  label: Text('${state.openTicketsCount}'),
                  child: const Icon(Icons.support_agent_outlined),
                ),
                selectedIcon: Badge(
                  isLabelVisible: state.openTicketsCount > 0,
                  label: Text('${state.openTicketsCount}'),
                  child: const Icon(Icons.support_agent_rounded),
                ),
                label: s.navAdminTickets,
              ),
            ],
          ),
        );
      },
    );
  }
}

class _ReviewQueueTab extends StatefulWidget {
  const _ReviewQueueTab({required this.state});

  final AdminState state;

  @override
  State<_ReviewQueueTab> createState() => _ReviewQueueTabState();
}

class _ReviewQueueTabState extends State<_ReviewQueueTab> {
  PropertyStatus? _filterStatus = PropertyStatus.pendingReview;
  final Set<String> _verifiedImagesIds = {};

  Future<void> _rejectWithReason(PropertyModel prop) async {
    final s = AppStrings.of(context);
    final reasonCtrl = TextEditingController();
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(s.tr('رفض العقار', 'Reject Property')),
        content: TextField(
          controller: reasonCtrl,
          minLines: 2,
          maxLines: 4,
          decoration: InputDecoration(
            labelText: s.tr('سبب الرفض', 'Rejection Reason'),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: Text(s.cancel),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: AppTheme.danger),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text(s.tr('تأكيد الرفض', 'Reject')),
          ),
        ],
      ),
    );
    if (confirm != true || !mounted) return;
    final err = await context.read<AdminCubit>().reviewProperty(
          propertyId: prop.id,
          decision: PropertyStatus.rejected,
          rejectionReason: reasonCtrl.text,
          imagesCheckedNoPhone: _verifiedImagesIds.contains(prop.id),
        );
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        backgroundColor: err == null ? AppTheme.success : AppTheme.danger,
        content: Text(
          err ?? s.tr('تم رفض العقار بنجاح.', 'Property rejected.'),
        ),
      ),
    );
  }

  Future<void> _revealOwnerDetails(PropertyModel prop) async {
    final s = AppStrings.of(context);
    final res = await context
        .read<AdminCubit>()
        .revealOwnerPrivateDetails(prop.ownerId);
    if (!mounted) return;
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(
          s.tr('بيانات المالك الخاصة', 'Owner Private Details'),
        ),
        content: res.error != null
            ? SelectableText(
                res.error!,
                style: const TextStyle(color: AppTheme.danger),
              )
            : res.details == null
                ? Text(
                    s.tr(
                      'لم يقم المالك بتسجيل بيانات التوثيق الخاصة بعد.',
                      'No private verification details recorded yet.',
                    ),
                  )
                : Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${s.tr('الاسم:', 'Name:')} ${prop.ownerName ?? '-'}'),
                      const SizedBox(height: 6),
                      SelectableText(
                        '${s.tr('الهاتف:', 'Phone:')} ${res.details!.phone}',
                      ),
                      const SizedBox(height: 6),
                      SelectableText(
                        '${s.tr('الرقم القومي:', 'National ID:')} ${res.details!.nationalId}',
                      ),
                    ],
                  ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: Text(s.close),
          ),
        ],
      ),
    );
  }

  Future<void> _confirmDelete(PropertyModel prop) async {
    final s = AppStrings.of(context);
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(s.tr('حذف العقار نهائياً', 'Delete Property')),
        content: Text(
          s.tr(
            'هل أنت متأكد من حذف «${prop.title}» نهائياً؟',
            'Are you sure you want to permanently delete "${prop.title}"?',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: Text(s.cancel),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: AppTheme.danger),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text(s.delete),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    final err = await context.read<AdminCubit>().deleteProperty(prop.id);
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        backgroundColor: err == null ? AppTheme.success : AppTheme.danger,
        content: Text(err ?? s.tr('تم حذف العقار.', 'Property deleted.')),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    final filtered = _filterStatus == null
        ? widget.state.properties
        : widget.state.properties
            .where((p) => p.status == _filterStatus)
            .toList();

    return Column(
      children: [
        SizedBox(
          height: 48,
          child: ListView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
            children: [
              Padding(
                padding: const EdgeInsetsDirectional.only(end: 8),
                child: ChoiceChip(
                  label: Text(
                    '${s.tr('قيد المراجعة', 'Pending')} (${widget.state.pendingPropertiesCount})',
                  ),
                  selected: _filterStatus == PropertyStatus.pendingReview,
                  onSelected: (_) => setState(
                    () => _filterStatus = PropertyStatus.pendingReview,
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsetsDirectional.only(end: 8),
                child: ChoiceChip(
                  label: Text(s.tr('معتمدة', 'Approved')),
                  selected: _filterStatus == PropertyStatus.approved,
                  onSelected: (_) =>
                      setState(() => _filterStatus = PropertyStatus.approved),
                ),
              ),
              Padding(
                padding: const EdgeInsetsDirectional.only(end: 8),
                child: ChoiceChip(
                  label: Text(s.tr('مرفوضة', 'Rejected')),
                  selected: _filterStatus == PropertyStatus.rejected,
                  onSelected: (_) =>
                      setState(() => _filterStatus = PropertyStatus.rejected),
                ),
              ),
              ChoiceChip(
                label: Text('${s.all} (${widget.state.properties.length})'),
                selected: _filterStatus == null,
                onSelected: (_) => setState(() => _filterStatus = null),
              ),
            ],
          ),
        ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () => context.read<AdminCubit>().refreshAll(),
            child: widget.state.loading && widget.state.properties.isEmpty
                ? const ArkanShimmerList(itemHeight: 190)
                : ListView(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                    physics: const AlwaysScrollableScrollPhysics(),
                    children: [
                      if (widget.state.error != null)
                        ErrorBanner(
                          message: widget.state.error!,
                          onRetry: () =>
                              context.read<AdminCubit>().refreshAll(),
                        ),
                      if (filtered.isEmpty)
                        SizedBox(
                          height: 300,
                          child: EmptyStateCard(
                            icon: Icons.fact_check_outlined,
                            title: s.tr(
                              'لا توجد عقارات في هذه الفئة',
                              'No listings in this category',
                            ),
                          ),
                        )
                      else
                        ...filtered.map((prop) {
                          final verified =
                              _verifiedImagesIds.contains(prop.id);
                          return ArkanSurfaceCard(
                            margin: const EdgeInsets.only(bottom: 12),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                if (prop.coverUrl != null) ...[
                                  ClipRRect(
                                    borderRadius: BorderRadius.circular(12),
                                    child: AspectRatio(
                                      aspectRatio: 16 / 8,
                                      child: CachedNetworkImage(
                                        imageUrl: prop.coverUrl!,
                                        fit: BoxFit.cover,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 10),
                                ],
                                Row(
                                  children: [
                                    Expanded(
                                      child: Text(
                                        prop.title,
                                        style: const TextStyle(
                                          fontSize: 15,
                                          fontWeight: FontWeight.w800,
                                        ),
                                      ),
                                    ),
                                    StatusPill(
                                      label: EnumMappers.propertyStatusLabel(
                                        prop.status,
                                        isArabic: s.isArabic,
                                      ),
                                      color: prop.status ==
                                              PropertyStatus.approved
                                          ? AppTheme.success
                                          : prop.status ==
                                                  PropertyStatus.rejected
                                              ? AppTheme.danger
                                              : AppTheme.warning,
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  '${prop.city} • ${AppFormatters.formatPrice(prop.price, isArabic: s.isArabic)} • ${prop.ownerName ?? s.tr('مالك', 'Owner')}',
                                  style: const TextStyle(fontSize: 12),
                                ),
                                const SizedBox(height: 6),
                                CheckboxListTile(
                                  contentPadding: EdgeInsets.zero,
                                  dense: true,
                                  controlAffinity:
                                      ListTileControlAffinity.leading,
                                  value: verified,
                                  onChanged: (v) {
                                    setState(() {
                                      if (v == true) {
                                        _verifiedImagesIds.add(prop.id);
                                      } else {
                                        _verifiedImagesIds.remove(prop.id);
                                      }
                                    });
                                  },
                                  title: Text(
                                    s.tr(
                                      'تم فحص الصور وخلوّها من أرقام الهواتف',
                                      'Verified photos have no phone numbers',
                                    ),
                                    style: const TextStyle(fontSize: 12),
                                  ),
                                ),
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 8,
                                  runSpacing: 8,
                                  children: [
                                    if (prop.status != PropertyStatus.approved)
                                      ElevatedButton.icon(
                                        onPressed: () async {
                                          final err = await context
                                              .read<AdminCubit>()
                                              .reviewProperty(
                                                propertyId: prop.id,
                                                decision:
                                                    PropertyStatus.approved,
                                                imagesCheckedNoPhone: verified,
                                              );
                                          if (!mounted) return;
                                          ScaffoldMessenger.of(context)
                                              .showSnackBar(
                                            SnackBar(
                                              backgroundColor: err == null
                                                  ? AppTheme.success
                                                  : AppTheme.danger,
                                              content: Text(
                                                err ??
                                                    s.tr(
                                                      'تم اعتماد ونشر العقار.',
                                                      'Property approved.',
                                                    ),
                                              ),
                                            ),
                                          );
                                        },
                                        icon: const Icon(
                                          Icons.check_rounded,
                                          size: 16,
                                        ),
                                        label: Text(s.tr('موافقة', 'Approve')),
                                        style: ElevatedButton.styleFrom(
                                          backgroundColor: AppTheme.success,
                                        ),
                                      ),
                                    if (prop.status != PropertyStatus.rejected)
                                      OutlinedButton.icon(
                                        onPressed: () =>
                                            _rejectWithReason(prop),
                                        icon: const Icon(
                                          Icons.close_rounded,
                                          size: 16,
                                          color: AppTheme.danger,
                                        ),
                                        label: Text(
                                          s.tr('رفض', 'Reject'),
                                          style: const TextStyle(
                                            color: AppTheme.danger,
                                          ),
                                        ),
                                      ),
                                    OutlinedButton.icon(
                                      onPressed: () =>
                                          _revealOwnerDetails(prop),
                                      icon: const Icon(
                                        Icons.badge_outlined,
                                        size: 16,
                                      ),
                                      label: Text(
                                        s.tr('بيانات المالك', 'Owner Info'),
                                      ),
                                    ),
                                    IconButton(
                                      tooltip: s.delete,
                                      onPressed: () => _confirmDelete(prop),
                                      icon: const Icon(
                                        Icons.delete_outline_rounded,
                                        color: AppTheme.danger,
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          );
                        }),
                    ],
                  ),
          ),
        ),
      ],
    );
  }
}

class _ChatsMonitorTab extends StatelessWidget {
  const _ChatsMonitorTab({
    required this.state,
    required this.currentUser,
  });

  final AdminState state;
  final ProfileModel currentUser;

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    return RefreshIndicator(
      onRefresh: () => context.read<AdminCubit>().refreshAll(),
      child: state.loading && state.conversations.isEmpty
          ? const ArkanShimmerList(itemHeight: 110)
          : ListView(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
              physics: const AlwaysScrollableScrollPhysics(),
              children: [
                if (state.error != null)
                  ErrorBanner(
                    message: state.error!,
                    onRetry: () => context.read<AdminCubit>().refreshAll(),
                  ),
                if (state.conversations.isEmpty)
                  SizedBox(
                    height: 300,
                    child: EmptyStateCard(
                      icon: Icons.forum_outlined,
                      title: s.tr('لا توجد محادثات مسجلة', 'No conversations yet'),
                    ),
                  )
                else
                  ...state.conversations.map((conv) {
                    final isClosed =
                        conv.status == ConversationStatus.closedByAdmin;
                    final isPaused = conv.status == ConversationStatus.paused;
                    final statusColor = isClosed
                        ? AppTheme.danger
                        : (isPaused ? AppTheme.warning : AppTheme.success);

                    return ArkanSurfaceCard(
                      margin: const EdgeInsets.only(bottom: 12),
                      onTap: () async {
                        await Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => ChatRoomScreen(
                              conversation: conv,
                              currentUser: currentUser,
                              isAdminMonitor: true,
                            ),
                          ),
                        );
                        if (!context.mounted) return;
                        context.read<AdminCubit>().refreshAll();
                      },
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  conv.propertyTitle ??
                                      s.tr('عقار مدرج', 'Listed Property'),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    fontSize: 14.5,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                              StatusPill(
                                label: EnumMappers.conversationStatusLabel(
                                  conv.status,
                                  isArabic: s.isArabic,
                                ),
                                color: statusColor,
                              ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          Text(
                            '${conv.buyerName ?? s.tr('مشتري', 'Buyer')} ↔ ${conv.counterpartyName ?? s.tr('المالك', 'Owner')}',
                            style: const TextStyle(fontSize: 12.5),
                          ),
                          const SizedBox(height: 10),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              if (isClosed)
                                ElevatedButton.icon(
                                  onPressed: () async {
                                    final res = await context
                                        .read<AdminCubit>()
                                        .updateConversationStatus(
                                          conversationId: conv.id,
                                          status: ConversationStatus.active,
                                        );
                                    if (!context.mounted) return;
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      SnackBar(
                                        backgroundColor: res.error == null
                                            ? AppTheme.success
                                            : AppTheme.danger,
                                        content: Text(
                                          res.error ??
                                              s.tr(
                                                'تمت إعادة فتح الشات بنجاح.',
                                                'Chat reopened successfully.',
                                              ),
                                        ),
                                      ),
                                    );
                                  },
                                  icon: const Icon(
                                    Icons.lock_open_rounded,
                                    size: 16,
                                  ),
                                  label: Text(s.reopenChat),
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: AppTheme.success,
                                  ),
                                )
                              else ...[
                                OutlinedButton.icon(
                                  onPressed: () async {
                                    final next = isPaused
                                        ? ConversationStatus.active
                                        : ConversationStatus.paused;
                                    final res = await context
                                        .read<AdminCubit>()
                                        .updateConversationStatus(
                                          conversationId: conv.id,
                                          status: next,
                                        );
                                    if (!context.mounted) return;
                                    if (res.error != null) {
                                      ScaffoldMessenger.of(context)
                                          .showSnackBar(
                                        SnackBar(
                                          backgroundColor: AppTheme.danger,
                                          content: Text(res.error!),
                                        ),
                                      );
                                    }
                                  },
                                  icon: Icon(
                                    isPaused
                                        ? Icons.play_arrow_rounded
                                        : Icons.pause_rounded,
                                    size: 16,
                                  ),
                                  label: Text(
                                    isPaused ? s.resumeChat : s.pauseChat,
                                  ),
                                ),
                                ElevatedButton.icon(
                                  onPressed: () async {
                                    final res = await context
                                        .read<AdminCubit>()
                                        .updateConversationStatus(
                                          conversationId: conv.id,
                                          status: ConversationStatus
                                              .closedByAdmin,
                                        );
                                    if (!context.mounted) return;
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      SnackBar(
                                        backgroundColor: res.error == null
                                            ? AppTheme.teal600
                                            : AppTheme.danger,
                                        content: Text(
                                          res.error ??
                                              s.tr(
                                                'تم إغلاق الشات.',
                                                'Chat closed.',
                                              ),
                                        ),
                                      ),
                                    );
                                  },
                                  icon: const Icon(
                                    Icons.lock_outline_rounded,
                                    size: 16,
                                  ),
                                  label: Text(s.closeChat),
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: AppTheme.danger,
                                  ),
                                ),
                              ],
                              if (conv.hasViolation)
                                StatusPill(
                                  label: s.tr('مخالفة مرصودة', 'Violation'),
                                  color: AppTheme.danger,
                                  icon: Icons.warning_amber_rounded,
                                ),
                            ],
                          ),
                        ],
                      ),
                    );
                  }),
              ],
            ),
    );
  }
}

class _AlertsTab extends StatelessWidget {
  const _AlertsTab({required this.state});

  final AdminState state;

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    return RefreshIndicator(
      onRefresh: () => context.read<AdminCubit>().refreshAll(),
      child: state.loading && state.notifications.isEmpty
          ? const ArkanShimmerList(itemHeight: 82)
          : ListView(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
              physics: const AlwaysScrollableScrollPhysics(),
              children: [
                if (state.notifications.isEmpty)
                  SizedBox(
                    height: 300,
                    child: EmptyStateCard(
                      icon: Icons.notifications_none_rounded,
                      title: s.tr('لا توجد إشعارات حالياً', 'No notifications'),
                    ),
                  )
                else
                  ...state.notifications.map(
                    (n) => ArkanSurfaceCard(
                      margin: const EdgeInsets.only(bottom: 10),
                      borderColor: n.isRead
                          ? null
                          : AppTheme.teal500.withValues(alpha: 0.45),
                      onTap: n.isRead
                          ? null
                          : () => context
                              .read<AdminCubit>()
                              .markNotificationRead(n.id),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Icon(
                            n.isRead
                                ? Icons.notifications_none_rounded
                                : Icons.notifications_active_rounded,
                            color: n.isRead ? Colors.grey : AppTheme.teal500,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  n.title,
                                  style: TextStyle(
                                    fontSize: 13.5,
                                    fontWeight: n.isRead
                                        ? FontWeight.w600
                                        : FontWeight.w800,
                                  ),
                                ),
                                const SizedBox(height: 3),
                                Text(
                                  n.message,
                                  style: const TextStyle(fontSize: 12),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  AppFormatters.formatRelativeTime(
                                    n.createdAt,
                                    isArabic: s.isArabic,
                                  ),
                                  style: const TextStyle(
                                    fontSize: 10.5,
                                    color: Colors.grey,
                                  ),
                                ),
                              ],
                            ),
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

class _SupportTicketsTab extends StatelessWidget {
  const _SupportTicketsTab({required this.state});

  final AdminState state;

  Future<void> _editTicket(BuildContext context, SupportTicketModel t) async {
    final s = AppStrings.of(context);
    var status = t.status;
    final notesCtrl = TextEditingController(text: t.adminNotes ?? '');

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.only(
            left: 20,
            right: 20,
            top: 4,
            bottom: MediaQuery.of(ctx).viewInsets.bottom + 24,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                t.subject,
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 6),
              Text(t.message, style: const TextStyle(fontSize: 13)),
              const SizedBox(height: 14),
              DropdownButtonFormField<SupportTicketStatus>(
                initialValue: status,
                decoration: InputDecoration(
                  labelText: s.tr('حالة التذكرة', 'Ticket Status'),
                ),
                items: SupportTicketStatus.values
                    .map(
                      (st) => DropdownMenuItem(
                        value: st,
                        child: Text(
                          EnumMappers.ticketStatusLabel(
                            st,
                            isArabic: s.isArabic,
                          ),
                        ),
                      ),
                    )
                    .toList(),
                onChanged: (v) {
                  if (v != null) setModalState(() => status = v);
                },
              ),
              const SizedBox(height: 12),
              TextField(
                controller: notesCtrl,
                minLines: 2,
                maxLines: 4,
                decoration: InputDecoration(
                  labelText: s.tr('ملاحظات الإدارة', 'Admin Notes'),
                ),
              ),
              const SizedBox(height: 16),
              ElevatedButton(
                onPressed: () async {
                  final err =
                      await context.read<AdminCubit>().updateSupportTicket(
                            ticketId: t.id,
                            status: status,
                            adminNotes: notesCtrl.text,
                          );
                  if (!ctx.mounted) return;
                  Navigator.of(ctx).pop();
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      backgroundColor:
                          err == null ? AppTheme.success : AppTheme.danger,
                      content: Text(
                        err ??
                            s.tr(
                              'تم تحديث التذكرة بنجاح.',
                              'Support ticket updated.',
                            ),
                      ),
                    ),
                  );
                },
                child: Text(s.save),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    return RefreshIndicator(
      onRefresh: () => context.read<AdminCubit>().refreshAll(),
      child: state.loading && state.tickets.isEmpty
          ? const ArkanShimmerList(itemHeight: 100)
          : ListView(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
              physics: const AlwaysScrollableScrollPhysics(),
              children: [
                if (state.tickets.isEmpty)
                  SizedBox(
                    height: 300,
                    child: EmptyStateCard(
                      icon: Icons.support_agent_outlined,
                      title: s.tr('لا توجد تذاكر دعم', 'No support tickets'),
                    ),
                  )
                else
                  ...state.tickets.map(
                    (t) => ArkanSurfaceCard(
                      margin: const EdgeInsets.only(bottom: 10),
                      onTap: () => _editTicket(context, t),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  t.subject,
                                  style: const TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                              StatusPill(
                                label: EnumMappers.ticketStatusLabel(
                                  t.status,
                                  isArabic: s.isArabic,
                                ),
                                color: t.status == SupportTicketStatus.resolved
                                    ? AppTheme.success
                                    : t.status == SupportTicketStatus.closed
                                        ? Colors.grey
                                        : AppTheme.warning,
                              ),
                            ],
                          ),
                          const SizedBox(height: 5),
                          Text(
                            t.message,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 12),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            '${t.userName ?? s.tr('مستخدم', 'User')} • ${AppFormatters.formatRelativeTime(t.createdAt, isArabic: s.isArabic)}',
                            style: const TextStyle(
                              fontSize: 11,
                              color: Colors.grey,
                            ),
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
