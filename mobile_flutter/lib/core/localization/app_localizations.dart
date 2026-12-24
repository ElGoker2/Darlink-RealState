import 'package:flutter/widgets.dart';

class AppStrings {
  const AppStrings(this.isArabic);

  final bool isArabic;

  static AppStrings of(BuildContext context) {
    final code = Localizations.localeOf(context).languageCode;
    return AppStrings(code == 'ar');
  }

  String tr(String ar, String en) => isArabic ? ar : en;

  String get brand => tr('أركان', 'Arkan');
  String get brandFull => tr('أركان للعقارات', 'Arkan Real Estate');
  String get adminConsole => tr('لوحة الإدارة', 'Admin Console');
  String get loading => tr('جارٍ التحميل...', 'Loading...');
  String get retry => tr('إعادة المحاولة', 'Retry');
  String get cancel => tr('إلغاء', 'Cancel');
  String get close => tr('إغلاق', 'Close');
  String get save => tr('حفظ', 'Save');
  String get delete => tr('حذف', 'Delete');
  String get confirm => tr('تأكيد', 'Confirm');
  String get search => tr('بحث', 'Search');
  String get reset => tr('إعادة ضبط', 'Reset');
  String get all => tr('الكل', 'All');
  String get signIn => tr('تسجيل الدخول', 'Sign In');
  String get signUp => tr('إنشاء حساب', 'Create Account');
  String get signOut => tr('تسجيل الخروج', 'Sign Out');

  // Navigation
  String get navExplore => tr('العقارات', 'Explore');
  String get navAddProperty => tr('إضافة عقار', 'List');
  String get navChats => tr('محادثاتي', 'My Chats');
  String get navProfile => tr('حسابي', 'Profile');
  String get navAdminQueue => tr('المراجعة', 'Queue');
  String get navAdminChats => tr('المحادثات', 'Chats');
  String get navAdminAlerts => tr('الإشعارات', 'Alerts');
  String get navAdminTickets => tr('الدعم', 'Tickets');

  // Auth
  String get welcomeBack => tr('مرحباً بعودتك إلى أركان', 'Welcome back to Arkan');
  String get createAccountTitle => tr('أنشئ حسابك الجديد', 'Create your Arkan account');
  String get email => tr('البريد الإلكتروني', 'Email address');
  String get password => tr('كلمة المرور', 'Password');
  String get fullName => tr('الاسم الكامل', 'Full name');
  String get buyerRole => tr('مشتري / باحث عن عقار', 'Buyer / Property Seeker');
  String get sellerRole => tr('عارض عقار / مالك', 'Seller / Property Owner');
  String get brokerRole => tr('سمسار / وسيط', 'Broker');
  String get adminRole => tr('إدارة المنصة', 'Administrator');
  String get bannedBanner => tr(
        'حسابك موقوف حالياً من إضافة العقارات أو إرسال الرسائل.',
        'Your account is currently suspended from posting properties or sending messages.',
      );

  // Chat
  String get chatMonitoredNotice => tr(
        'هذه المحادثة مراقبة. يُمنع إرسال أرقام الهاتف أو الروابط الخارجية أو طلب التواصل خارج المنصة.',
        'This chat is monitored. Sharing phone numbers, external links, or off-platform contacts is blocked.',
      );
  String get chatPausedBanner => tr(
        'تم إيقاف هذه المحادثة مؤقتاً من قبل الإدارة.',
        'This conversation is temporarily paused by management.',
      );
  String get chatClosedBanner => tr(
        'تم إغلاق هذه المحادثة نهائياً من قبل الإدارة.',
        'This conversation has been closed by management.',
      );
  String get reopenChat => tr('إعادة فتح الشات', 'Reopen Chat');
  String get closeChat => tr('إغلاق الشات', 'Close Chat');
  String get pauseChat => tr('إيقاف مؤقت', 'Pause');
  String get resumeChat => tr('استئناف', 'Resume');
}
