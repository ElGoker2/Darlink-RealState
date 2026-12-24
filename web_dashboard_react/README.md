# لوحة تحكم الإدارة والموظفين — أركان للعقارات (`web_dashboard_react`)

تطبيق React.js + Tailwind CSS (RTL Arabic) مربوط مباشرة بـ Supabase:
- **مركز الإشعارات والنشاط** (Realtime من جدول `notifications`)
- **طابور مراجعة العقارات** (مع فحص الصور لعدم وجود أرقام هاتف، وعرض بيانات المالك الخاصة من `user_private_details` للإدارة فقط)
- **إدارة المستخدمين والأدوار** (ترقية إلى `broker` أو `admin`، وحظر/فك حظر الحسابات)
- **مراقبة المحادثات المباشرة** (إيقاف مؤقت `paused`، إغلاق `closed_by_admin`، انضمام/مغادرة `admin_joined`، واختبار محرك منع التسريب)

## التشغيل
```bash
cp .env.example .env
# أضف VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```
