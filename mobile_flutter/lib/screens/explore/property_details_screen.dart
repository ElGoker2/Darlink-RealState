import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../core/localization/app_localizations.dart';
import '../../core/utils/error_formatter.dart';
import '../../core/utils/formatters.dart';
import '../../models/models.dart';
import '../../services/arkan_repository.dart';
import '../../theme/app_theme.dart';
import '../chat/chat_room_screen.dart';
import '../widgets/common_widgets.dart';

class PropertyDetailsScreen extends StatefulWidget {
  const PropertyDetailsScreen({
    super.key,
    required this.property,
    required this.onRequestSignIn,
    this.currentUser,
  });

  final PropertyModel property;
  final ProfileModel? currentUser;
  final VoidCallback onRequestSignIn;

  @override
  State<PropertyDetailsScreen> createState() => _PropertyDetailsScreenState();
}

class _PropertyDetailsScreenState extends State<PropertyDetailsScreen> {
  final PageController _pageCtrl = PageController();
  int _activeIndex = 0;
  bool _startingChat = false;

  @override
  void dispose() {
    _pageCtrl.dispose();
    super.dispose();
  }

  Future<void> _startChat({required bool withBroker}) async {
    final s = AppStrings.of(context);
    final user = widget.currentUser;
    if (user == null) {
      widget.onRequestSignIn();
      return;
    }

    if (user.isBanned) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(s.bannedBanner)),
      );
      return;
    }

    final targetId = withBroker
        ? (widget.property.brokerId ?? widget.property.ownerId)
        : widget.property.ownerId;
    final targetType =
        withBroker && widget.property.brokerId != null ? 'broker' : 'owner';

    if (targetId == user.id) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            s.tr('هذا العقار تابع لحسابك.', 'This is your own listing.'),
          ),
        ),
      );
      return;
    }

    setState(() => _startingChat = true);
    try {
      final repo = context.read<ArkanRepository>();
      final conversation = await repo.startOrGetConversation(
        propertyId: widget.property.id,
        counterpartyId: targetId,
        counterpartyType: targetType,
      );
      if (!mounted) return;
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => ChatRoomScreen(
            conversation: conversation,
            currentUser: user,
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: AppTheme.danger,
          content: Text(formatSupabaseError(e)),
        ),
      );
    } finally {
      if (mounted) setState(() => _startingChat = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    final p = widget.property;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final images = p.images;

    return Scaffold(
      appBar: AppBar(
        title: Text(
          p.title,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
        ),
        actions: [
          if (widget.currentUser != null)
            IconButton(
              tooltip: s.tr('الإبلاغ / دعم فني', 'Report / Support'),
              onPressed: () => showSupportTicketSheet(
                context,
                propertyId: p.id,
                propertyTitle: p.title,
              ),
              icon: const Icon(Icons.support_agent_rounded),
            ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 110),
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(20),
            child: AspectRatio(
              aspectRatio: 16 / 10,
              child: images.isEmpty
                  ? Container(
                      color: isDark
                          ? const Color(0xFF1E293B)
                          : const Color(0xFFE2E8F0),
                      alignment: Alignment.center,
                      child: const Icon(Icons.apartment_rounded, size: 54),
                    )
                  : Stack(
                      children: [
                        PageView.builder(
                          controller: _pageCtrl,
                          itemCount: images.length,
                          onPageChanged: (i) =>
                              setState(() => _activeIndex = i),
                          itemBuilder: (_, i) => CachedNetworkImage(
                            imageUrl: images[i].imageUrl,
                            fit: BoxFit.cover,
                          ),
                        ),
                        if (images.length > 1)
                          Positioned(
                            bottom: 10,
                            left: 0,
                            right: 0,
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: List.generate(
                                images.length,
                                (i) => AnimatedContainer(
                                  duration: const Duration(milliseconds: 200),
                                  margin:
                                      const EdgeInsets.symmetric(horizontal: 3),
                                  width: i == _activeIndex ? 18 : 7,
                                  height: 7,
                                  decoration: BoxDecoration(
                                    color: i == _activeIndex
                                        ? AppTheme.teal500
                                        : Colors.white.withValues(alpha: 0.65),
                                    borderRadius: BorderRadius.circular(99),
                                  ),
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
            ),
          ),
          const SizedBox(height: 14),
          ArkanSurfaceCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    StatusPill(
                      label: EnumMappers.propertyTypeLabel(
                        p.propertyType,
                        isArabic: s.isArabic,
                      ),
                      color: AppTheme.teal500,
                    ),
                    StatusPill(
                      label: EnumMappers.paymentTermsLabel(
                        p.paymentTerms,
                        isArabic: s.isArabic,
                      ),
                      color: AppTheme.emerald600,
                    ),
                    StatusPill(
                      label: EnumMappers.finishingLabel(
                        p.finishingStatus,
                        isArabic: s.isArabic,
                      ),
                      color: const Color(0xFF0EA5E9),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Text(
                  AppFormatters.formatPrice(p.price, isArabic: s.isArabic),
                  style: const TextStyle(
                    fontSize: 22,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.teal500,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  p.title,
                  style: const TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    const Icon(
                      Icons.location_on_outlined,
                      size: 16,
                      color: AppTheme.teal500,
                    ),
                    const SizedBox(width: 4),
                    Expanded(
                      child: Text(
                        [p.city, p.district, p.fullAddress]
                            .where((e) => e.trim().isNotEmpty)
                            .join(' • '),
                        style: TextStyle(
                          fontSize: 13,
                          color: isDark
                              ? Colors.white70
                              : const Color(0xFF475569),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          ArkanSurfaceCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  s.tr('مواصفات العقار', 'Property Specifications'),
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 12),
                GridView.count(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  crossAxisCount: 2,
                  childAspectRatio: 2.9,
                  crossAxisSpacing: 10,
                  mainAxisSpacing: 10,
                  children: [
                    _DetailStat(
                      icon: Icons.square_foot_rounded,
                      label: s.tr('المساحة', 'Area'),
                      value: AppFormatters.formatArea(
                        p.areaSqm,
                        isArabic: s.isArabic,
                      ),
                    ),
                    _DetailStat(
                      icon: Icons.bed_outlined,
                      label: s.tr('الغرف', 'Rooms'),
                      value: '${p.rooms}',
                    ),
                    _DetailStat(
                      icon: Icons.bathtub_outlined,
                      label: s.tr('الحمامات', 'Bathrooms'),
                      value: '${p.bathrooms}',
                    ),
                    _DetailStat(
                      icon: Icons.layers_outlined,
                      label: s.tr('الطابق', 'Floor'),
                      value: '${p.floorNumber}',
                    ),
                    _DetailStat(
                      icon: Icons.compass_calibration_outlined,
                      label: s.tr('الواجهة', 'Orientation'),
                      value: p.orientation,
                    ),
                    _DetailStat(
                      icon: Icons.person_outline_rounded,
                      label: s.tr('المعلن', 'Lister'),
                      value: p.ownerName ?? s.tr('مالك معتمد', 'Verified Owner'),
                    ),
                  ],
                ),
              ],
            ),
          ),
          if (p.description != null && p.description!.trim().isNotEmpty) ...[
            const SizedBox(height: 12),
            ArkanSurfaceCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    s.tr('الوصف', 'Description'),
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    p.description!,
                    style: TextStyle(
                      fontSize: 13,
                      height: 1.6,
                      color: isDark ? Colors.white70 : const Color(0xFF334155),
                    ),
                  ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: AppTheme.teal500.withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: AppTheme.teal500.withValues(alpha: 0.3),
              ),
            ),
            child: Row(
              children: [
                const Icon(
                  Icons.verified_user_outlined,
                  color: AppTheme.teal500,
                  size: 18,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    s.chatMonitoredNotice,
                    style: const TextStyle(fontSize: 11.5, height: 1.45),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
      bottomNavigationBar: SafeArea(
        child: Container(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
          decoration: BoxDecoration(
            color: isDark
                ? AppTheme.darkSurface.withValues(alpha: 0.96)
                : Colors.white.withValues(alpha: 0.96),
            border: Border(
              top: BorderSide(color: Theme.of(context).dividerColor),
            ),
          ),
          child: Row(
            children: [
              Expanded(
                child: ElevatedButton.icon(
                  onPressed:
                      _startingChat ? null : () => _startChat(withBroker: false),
                  icon: _startingChat
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Icon(Icons.chat_bubble_outline_rounded, size: 18),
                  label: Text(
                    s.tr('تواصل مع المالك', 'Chat with Owner'),
                  ),
                ),
              ),
              if (p.brokerId != null) ...[
                const SizedBox(width: 10),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _startingChat
                        ? null
                        : () => _startChat(withBroker: true),
                    icon: const Icon(Icons.badge_outlined, size: 18),
                    label: Text(
                      s.tr('تواصل مع الوسيط', 'Chat Broker'),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _DetailStat extends StatelessWidget {
  const _DetailStat({
    required this.icon,
    required this.label,
    required this.value,
  });

  final IconData icon;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: isDark
            ? Colors.white.withValues(alpha: 0.04)
            : const Color(0xFFF1F5F9),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        children: [
          Icon(icon, size: 18, color: AppTheme.teal500),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(
                  label,
                  style: TextStyle(
                    fontSize: 10.5,
                    color: isDark ? Colors.white54 : const Color(0xFF64748B),
                  ),
                ),
                Text(
                  value,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
