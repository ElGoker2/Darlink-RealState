# Arkan Real Estate Platform — Flutter Mobile App

تطبيق الموبايل الكامل لمنصة **أركان العقارية (Arkan)** مبني بـ **Flutter + Dart + BLoC/Cubit + Supabase**، متصل بنفس قاعدة البيانات ونفس الـ Storage Bucket (`property-images`) الخاصة بلوحة الويب.

## هيكل المشروع (`lib/`)

```text
lib/
├── main.dart
├── core/
│   ├── config/supabase_config.dart
│   ├── localization/app_localizations.dart
│   └── utils/
│       ├── anti_leak.dart
│       ├── error_formatter.dart
│       └── formatters.dart
├── theme/app_theme.dart
├── models/models.dart
├── services/arkan_repository.dart
├── cubits/
│   ├── preferences_cubit.dart
│   ├── auth_cubit.dart
│   ├── properties_cubit.dart
│   ├── inbox_cubit.dart
│   └── admin_cubit.dart
└── screens/
    ├── main_shell.dart
    ├── widgets/common_widgets.dart
    ├── auth/auth_screen.dart
    ├── explore/
    │   ├── explore_screen.dart
    │   └── property_details_screen.dart
    ├── seller/add_property_screen.dart
    ├── chat/
    │   ├── my_chats_screen.dart
    │   └── chat_room_screen.dart
    ├── profile/profile_screen.dart
    └── admin/admin_dashboard_screen.dart
```

## خطوات التشغيل المحلي

1. انسخ ملف البيئة وأضف مفاتيح Supabase الخاصة بك:
   ```bash
   cp .env.example .env
   ```
   ثم عدّل القيم:
   ```env
   SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
   ```

2. ثبّت الحزم وشغّل التطبيق:
   ```bash
   flutter pub get
   flutter run
   ```

   *(أو بدون ملف `.env` عبر `--dart-define`:)*
   ```bash
   flutter run --dart-define=SUPABASE_URL=... --dart-define=SUPABASE_ANON_KEY=...
   ```

## أبرز المزايا والضوابط المطبقة

- **عميل Supabase واحد موحد:** عبر `SupabaseConfig.client` فقط (`Supabase.instance.client`) مع `ensureActiveSession()` قبل كل عملية حساسة.
- **عزل صلاحيات الأدمن:** الزائر والمستخدم العادي (`buyer` / `seller` / `broker`) لا يريان أي أزرار أو خيارات خاصة بالأدمن؛ بينما يتم توجيه `admin` مباشرة إلى `AdminDashboardScreen`.
- **حماية `user_private_details`:** يتم إرسال `user_id`, `national_id`, `phone`, `updated_at` فقط، مع مزامنة `full_name` داخل `profiles`.
- **رفع العقارات والصور:** إدراج العقار أولاً بحالة `pending_review` ثم رفع الصور إلى `property-images` في المسار `${userId}/${propertyId}/${timestamp}_${index}.${ext}` وإدراج الصفوف في `property_images` بالأعمدة الفعلية للـ schema (`property_id`, `image_url`, `storage_path`, `has_phone_warning`, `admin_verified_clean`, `display_order`).
- **الشات الآمن + النقطة الحمراء Realtime:** فحص Anti-Leak (أرقام، أرقام هندية، أرقام مكتوبة بالحروف، روابط/واتساب، عبارات المقابلة خارج المنصة)، دعم `recipient_id` / `counterparty_id`، ومؤشر غير مقروء متوافق مع RLS عبر `SELECT` + `SharedPreferences`.
- **إدارة الشات من الأدمن:** أزرار واضحة لإغلاق المحادثة، إيقافها مؤقتاً، استئنافها، وإعادة فتحها (`Reopen Chat`).
- **رسائل خطأ حقيقية:** استخراج `message` و `code` و `details` و `hint` عبر `formatSupabaseError()`.
