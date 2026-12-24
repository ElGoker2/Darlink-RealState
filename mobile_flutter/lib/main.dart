import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'core/config/supabase_config.dart';
import 'cubits/admin_cubit.dart';
import 'cubits/auth_cubit.dart';
import 'cubits/inbox_cubit.dart';
import 'cubits/preferences_cubit.dart';
import 'cubits/properties_cubit.dart';
import 'screens/main_shell.dart';
import 'services/arkan_repository.dart';
import 'theme/app_theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  String? startupError;
  try {
    await dotenv.load(fileName: '.env');
  } catch (_) {
    // Allow passing SUPABASE_URL / SUPABASE_ANON_KEY via --dart-define as fallback.
  }

  try {
    await SupabaseConfig.initialize();
  } catch (e) {
    startupError = e.toString();
  }

  runApp(ArkanMobileApp(startupError: startupError));
}

class ArkanMobileApp extends StatelessWidget {
  const ArkanMobileApp({super.key, this.startupError});

  final String? startupError;

  @override
  Widget build(BuildContext context) {
    if (startupError != null) {
      return MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: AppTheme.dark(isArabic: true),
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(
            body: Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(
                      Icons.settings_suggest_rounded,
                      size: 56,
                      color: AppTheme.warning,
                    ),
                    const SizedBox(height: 14),
                    const Text(
                      'تعذّر تهيئة الاتصال بـ Supabase',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 8),
                    SelectableText(
                      startupError!,
                      textAlign: TextAlign.center,
                      style: const TextStyle(fontSize: 13),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
    }

    final repository = ArkanRepository();

    return RepositoryProvider<ArkanRepository>.value(
      value: repository,
      child: MultiBlocProvider(
        providers: [
          BlocProvider<PreferencesCubit>(
            create: (_) => PreferencesCubit()..loadPreferences(),
          ),
          BlocProvider<AuthCubit>(
            create: (_) => AuthCubit(repository)..initialize(),
          ),
          BlocProvider<PropertiesCubit>(
            create: (_) => PropertiesCubit(repository),
          ),
          BlocProvider<InboxCubit>(
            create: (_) => InboxCubit(repository),
          ),
          BlocProvider<AdminCubit>(
            create: (_) => AdminCubit(repository),
          ),
        ],
        child: BlocBuilder<PreferencesCubit, PreferencesState>(
          builder: (context, prefs) {
            return MaterialApp(
              title: prefs.isArabic ? 'أركان للعقارات' : 'Arkan Real Estate',
              debugShowCheckedModeBanner: false,
              locale: prefs.locale,
              supportedLocales: const [Locale('ar'), Locale('en')],
              localizationsDelegates: const [
                GlobalMaterialLocalizations.delegate,
                GlobalWidgetsLocalizations.delegate,
                GlobalCupertinoLocalizations.delegate,
              ],
              themeMode: prefs.themeMode,
              theme: AppTheme.light(isArabic: prefs.isArabic),
              darkTheme: AppTheme.dark(isArabic: prefs.isArabic),
              home: const MainShell(),
            );
          },
        ),
      ),
    );
  }
}
