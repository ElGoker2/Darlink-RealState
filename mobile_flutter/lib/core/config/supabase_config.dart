import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

/// Single unified Supabase configuration & client accessor for the entire app.
/// Never create a second SupabaseClient or call raw http/fetch requests manually.
class SupabaseConfig {
  SupabaseConfig._();

  static bool _initialized = false;

  static String get url {
    final fromEnv = dotenv.env['SUPABASE_URL']?.trim() ?? '';
    if (fromEnv.isNotEmpty) return fromEnv;
    return const String.fromEnvironment('SUPABASE_URL', defaultValue: '');
  }

  static String get anonKey {
    final fromEnv = dotenv.env['SUPABASE_ANON_KEY']?.trim() ?? '';
    if (fromEnv.isNotEmpty) return fromEnv;
    return const String.fromEnvironment('SUPABASE_ANON_KEY', defaultValue: '');
  }

  static bool get isConfigured {
    return url.startsWith('http') &&
        !url.contains('YOUR_PROJECT_REF') &&
        anonKey.isNotEmpty &&
        !anonKey.contains('YOUR_SUPABASE_ANON_KEY');
  }

  static Future<void> initialize() async {
    if (_initialized) return;
    if (!isConfigured) {
      throw StateError(
        'إعدادات Supabase غير مكتملة. تأكد من ضبط SUPABASE_URL و SUPABASE_ANON_KEY داخل ملف .env.',
      );
    }

    await Supabase.initialize(
      url: url,
      anonKey: anonKey,
      authOptions: const FlutterAuthClientOptions(
        authFlowType: AuthFlowType.pkce,
        autoRefreshToken: true,
      ),
    );
    _initialized = true;
  }

  /// Single global SupabaseClient instance.
  static SupabaseClient get client => Supabase.instance.client;

  /// Verifies an active authenticated session and refreshes it if near expiry
  /// or already expired. Throws a clear message if no valid session exists.
  static Future<Session> ensureActiveSession() async {
    final auth = client.auth;
    Session? session = auth.currentSession;

    if (session == null) {
      throw const AuthException(
        'انتهت جلستك أو لم تقم بتسجيل الدخول. يرجى تسجيل الدخول مرة أخرى.',
      );
    }

    final expiresAt = session.expiresAt;
    final nowSeconds = DateTime.now().millisecondsSinceEpoch ~/ 1000;
    final isExpiringSoon = expiresAt != null && expiresAt - nowSeconds < 60;

    if (isExpiringSoon || session.isExpired) {
      try {
        final refreshed = await auth.refreshSession();
        session = refreshed.session;
      } on AuthException catch (e) {
        throw AuthException(
          'تعذّر تجديد الجلسة (${e.message}). يرجى إعادة تسجيل الدخول.',
          statusCode: e.statusCode,
        );
      }
    }

    if (session == null) {
      throw const AuthException(
        'الجلسة غير صالحة حالياً. يرجى تسجيل الدخول مجدداً.',
      );
    }

    return session;
  }
}
