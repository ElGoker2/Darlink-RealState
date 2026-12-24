enum LeakCategory {
  phoneDigits,
  phoneWords,
  externalLink,
  offPlatformMeetup,
}

class AntiLeakResult {
  const AntiLeakResult({
    required this.isFlagged,
    required this.categories,
    required this.reasons,
  });

  final bool isFlagged;
  final List<LeakCategory> categories;
  final List<String> reasons;
}

class AntiLeakInspector {
  AntiLeakInspector._();

  static const Map<String, String> _arabicDigits = {
    '٠': '0',
    '١': '1',
    '٢': '2',
    '٣': '3',
    '٤': '4',
    '٥': '5',
    '٦': '6',
    '٧': '7',
    '٨': '8',
    '٩': '9',
    '۰': '0',
    '۱': '1',
    '۲': '2',
    '۳': '3',
    '۴': '4',
    '۵': '5',
    '۶': '6',
    '۷': '7',
    '۸': '8',
    '۹': '9',
  };

  static const Map<String, String> _spokenNumbers = {
    'صفر': '0',
    'زيرو': '0',
    'واحد': '1',
    'وان': '1',
    'اتنين': '2',
    'اثنين': '2',
    'تنين': '2',
    'تو': '2',
    'تلاتة': '3',
    'تلاته': '3',
    'ثلاثة': '3',
    'ثلاثه': '3',
    'تري': '3',
    'اربعة': '4',
    'اربعه': '4',
    'أربعة': '4',
    'أربعه': '4',
    'فور': '4',
    'خمسة': '5',
    'خمسه': '5',
    'فايف': '5',
    'ستة': '6',
    'سته': '6',
    'سكس': '6',
    'سبعة': '7',
    'سبعه': '7',
    'سفن': '7',
    'تمانية': '8',
    'تمانيه': '8',
    'ثمانية': '8',
    'ثمانيه': '8',
    'ايت': '8',
    'تسعة': '9',
    'تسعه': '9',
    'ناين': '9',
    'zero': '0',
    'oh': '0',
    'one': '1',
    'two': '2',
    'three': '3',
    'four': '4',
    'five': '5',
    'six': '6',
    'seven': '7',
    'eight': '8',
    'nine': '9',
  };

  static final RegExp _phoneDigitsPattern = RegExp(
    r'(01[0125]\d{8}|0020\d{9,10}|201[0125]\d{8}|05\d{8}|9665\d{8}|\d{8,})',
  );

  static final List<RegExp> _externalPatterns = [
    RegExp(r'\bwa\.me\b', caseSensitive: false),
    RegExp(r'whatsapp', caseSensitive: false),
    RegExp(r'واتس(\s*اب)?', caseSensitive: false),
    RegExp(r'وتس(\s*اب)?', caseSensitive: false),
    RegExp(r'\bt\.me\b', caseSensitive: false),
    RegExp(r'telegram', caseSensitive: false),
    RegExp(r'تلجرام|تليجرام', caseSensitive: false),
    RegExp(r'facebook\.com|fb\.com', caseSensitive: false),
    RegExp(r'فيسبوك|فيس\s*بوك', caseSensitive: false),
    RegExp(r'instagram\.com', caseSensitive: false),
    RegExp(r'انستجرام|انستا', caseSensitive: false),
    RegExp(r'snapchat|سناب\s*شات', caseSensitive: false),
    RegExp(r'https?://\S+', caseSensitive: false),
    RegExp(r'www\.\S+', caseSensitive: false),
    RegExp(r'mailto:', caseSensitive: false),
    RegExp(r'[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}', caseSensitive: false),
  ];

  static final List<RegExp> _offPlatformPatterns = [
    RegExp(r'نتقابل\s*(بره|برا|خارج)', caseSensitive: false),
    RegExp(r'(خارج|بره|برا)\s*(التطبيق|المنصة|الموقع|الأبلكيشن)', caseSensitive: false),
    RegExp(r'(كلمني|تواصل)\s*(بره|برا|خاص|مباشرة|مباشر)', caseSensitive: false),
    RegExp(r'(ابعت|ارسلي|هات|ديني)\s*(رقمك|تليفونك|موبايلك|واتسك|الرقم)', caseSensitive: false),
    RegExp(r'(رقمي|تليفوني|موبايلي)\s*(هو|اهو|:\s*)', caseSensitive: false),
    RegExp(r'meet\s*(outside|off\s*platform)', caseSensitive: false),
    RegExp(r'call\s*me\s*(directly|outside)', caseSensitive: false),
    RegExp(r'dm\s*me\s*on', caseSensitive: false),
    RegExp(r'send\s*(your\s*)?(number|whatsapp|phone)', caseSensitive: false),
  ];

  static String _normalizeDigits(String input) {
    final buffer = StringBuffer();
    for (final rune in input.toLowerCase().runes) {
      final ch = String.fromCharCode(rune);
      buffer.write(_arabicDigits[ch] ?? ch);
    }
    return buffer.toString();
  }

  static int _countWordNumberRun(String input) {
    final cleaned = _normalizeDigits(input)
        .replaceAll(RegExp(r'[^\p{L}\p{N}\s]', unicode: true), ' ');
    final tokens = cleaned.split(RegExp(r'\s+')).where((t) => t.isNotEmpty);

    var current = 0;
    var maxRun = 0;
    for (final token in tokens) {
      if (_spokenNumbers.containsKey(token) || RegExp(r'^[0-9]$').hasMatch(token)) {
        current++;
        if (current > maxRun) maxRun = current;
      } else {
        current = 0;
      }
    }
    return maxRun;
  }

  static AntiLeakResult inspect(String body, {bool isArabic = true}) {
    final normalized = _normalizeDigits(body);
    final digitsOnly = normalized.replaceAll(RegExp(r'[^0-9]'), '');

    final categories = <LeakCategory>[];
    final reasons = <String>[];

    if (_phoneDigitsPattern.hasMatch(digitsOnly)) {
      categories.add(LeakCategory.phoneDigits);
      reasons.add(
        isArabic
            ? 'تم رصد رقم هاتف (متصل أو مفصول بمسافات أو رموز).'
            : 'Phone number detected (plain, Arabic-Indic, or spaced digits).',
      );
    }

    if (_countWordNumberRun(body) >= 5) {
      categories.add(LeakCategory.phoneWords);
      reasons.add(
        isArabic
            ? 'تم رصد محاولة كتابة رقم هاتف بالحروف العربية أو الإنجليزية.'
            : 'Spelled-out phone number detected in Arabic or English words.',
      );
    }

    if (_externalPatterns.any((p) => p.hasMatch(normalized))) {
      categories.add(LeakCategory.externalLink);
      reasons.add(
        isArabic
            ? 'تم رصد رابط أو وسيلة تواصل خارجية (واتساب، بريد، أو شبكات تواصل).'
            : 'External link, email, or messaging handle detected.',
      );
    }

    if (_offPlatformPatterns.any((p) => p.hasMatch(normalized))) {
      categories.add(LeakCategory.offPlatformMeetup);
      reasons.add(
        isArabic
            ? 'تم رصد عبارة تحاول نقل التواصل أو المقابلة خارج المنصة.'
            : 'Attempt to move communication or meet off-platform detected.',
      );
    }

    return AntiLeakResult(
      isFlagged: categories.isNotEmpty,
      categories: categories,
      reasons: reasons,
    );
  }
}
