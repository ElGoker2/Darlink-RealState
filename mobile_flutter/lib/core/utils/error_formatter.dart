import 'package:supabase_flutter/supabase_flutter.dart';

/// Extracts real, actionable details (message, code, details, hint) from
/// Supabase exceptions instead of hiding them behind generic error strings.
String formatSupabaseError(Object error, {String? fallback}) {
  if (error is PostgrestException) {
    final parts = <String>[];
    if (error.message.trim().isNotEmpty) {
      parts.add(error.message.trim());
    }
    if (error.code != null && error.code!.trim().isNotEmpty) {
      parts.add('[${error.code!.trim()}]');
    }
    if (error.details != null && error.details.toString().trim().isNotEmpty) {
      parts.add(error.details.toString().trim());
    }
    if (error.hint != null && error.hint!.trim().isNotEmpty) {
      parts.add('Hint: ${error.hint!.trim()}');
    }
    if (parts.isNotEmpty) return parts.join(' — ');
  }

  if (error is StorageException) {
    final parts = <String>[];
    if (error.message.trim().isNotEmpty) {
      parts.add(error.message.trim());
    }
    if (error.statusCode != null && error.statusCode!.trim().isNotEmpty) {
      parts.add('[${error.statusCode!.trim()}]');
    }
    if (error.error != null && error.error!.trim().isNotEmpty) {
      parts.add(error.error!.trim());
    }
    if (parts.isNotEmpty) return parts.join(' — ');
  }

  if (error is AuthException) {
    final parts = <String>[];
    if (error.message.trim().isNotEmpty) {
      parts.add(error.message.trim());
    }
    if (error.statusCode != null && error.statusCode!.trim().isNotEmpty) {
      parts.add('[${error.statusCode!.trim()}]');
    }
    if (parts.isNotEmpty) return parts.join(' — ');
  }

  final raw = error.toString().trim();
  if (raw.isNotEmpty && raw != 'Exception') {
    return raw.replaceFirst(RegExp(r'^Exception:\s*'), '');
  }

  return fallback ?? 'حدث خطأ غير متوقع في الاتصال بقاعدة البيانات.';
}

bool isNoRowsError(Object error) {
  return error is PostgrestException && error.code == 'PGRST116';
}

bool isMissingColumnError(Object error) {
  if (error is! PostgrestException) return false;
  return error.code == '42703' || error.code == 'PGRST204';
}
