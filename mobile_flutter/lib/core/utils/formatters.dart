import 'package:flutter/widgets.dart';
import 'package:intl/intl.dart';

class AppFormatters {
  AppFormatters._();

  static String formatPrice(num price, {required bool isArabic}) {
    final fmt = NumberFormat('#,##0', isArabic ? 'ar_EG' : 'en_US');
    return '${fmt.format(price)} ${isArabic ? 'ج.م' : 'EGP'}';
  }

  static String formatArea(num area, {required bool isArabic}) {
    final fmt = NumberFormat('#,##0.#', 'en_US');
    return '${fmt.format(area)} ${isArabic ? 'م²' : 'm²'}';
  }

  static String formatRelativeTime(DateTime date, {required bool isArabic}) {
    final now = DateTime.now();
    final diff = now.difference(date);

    if (diff.inSeconds < 60) {
      return isArabic ? 'الآن' : 'Just now';
    }
    if (diff.inMinutes < 60) {
      final m = diff.inMinutes;
      return isArabic ? 'منذ $m د' : '${m}m ago';
    }
    if (diff.inHours < 24) {
      final h = diff.inHours;
      return isArabic ? 'منذ $h س' : '${h}h ago';
    }
    if (diff.inDays < 7) {
      final d = diff.inDays;
      return isArabic ? 'منذ $d ي' : '${d}d ago';
    }
    return DateFormat('yyyy/MM/dd', 'en_US').format(date.toLocal());
  }

  static String initials(String fullName) {
    final trimmed = fullName.trim();
    if (trimmed.isEmpty) return 'أ';
    final parts = trimmed.split(RegExp(r'\s+'));
    if (parts.length == 1) {
      return parts.first.characters.take(2).toString().toUpperCase();
    }
    return '${parts.first.characters.first}${parts.last.characters.first}'
        .toUpperCase();
  }
}
