/*
 * English / Arabic for the J&A Supermarket pages.
 * In HTML:  data-i18n="key" (text), data-i18n-ph="key" (placeholder), data-i18n-title="key" (tooltip)
 * In JS:    t('key', { n: 3 })  ->  text with {n} replaced
 * The choice is saved in this browser (localStorage 'ja_lang').
 */
(function () {
  const T = {
    en: {
      account_created: 'Your account is ready – log in now.',
      phone_taken: 'This number is already in use.', login_q: 'Log in?', staff_login: 'Staff login',
      track_title: 'Order tracking', track_step: 'Step {n} of 4', track_cancelled: 'This order was cancelled.',
      track_placed: 'Order placed', track_placed_d: 'We got your order', track_placed_now: 'We are preparing your order',
      track_packed: 'Packed', track_packed_d: 'Your bags are packed', track_packed_now: 'Your order is packed',
      track_on_the_way: 'On the way', track_on_the_way_d: 'The driver took the package', track_on_the_way_now: 'The driver took your package',
      track_delivered: 'Delivered', track_delivered_d: 'At your door', track_delivered_now: 'Delivered – enjoy!',
      status_packed: 'Packed', status_on_the_way: 'On the way',
      supermarket: 'SUPERMARKET', tap_logo: 'Tap the logo to enter the 3D store', see_more: 'See more',
      f1_t: 'A real 3D store', f2_t: 'Sale corner', f3_t: 'J&A wallet', f4_t: 'Points on every order',
      sale_title: 'Today in the sale corner', sale_sub: 'Close to their expiry date, so they are cheaper – updated every day.',
      sale_none: 'No sale items today – come back tomorrow.', help: 'Help',
      report_help: 'Something wrong with the store, an order or your account? Tell us.', pw_help: 'At least 6 characters',
      store_name: 'J&A Supermarket', tagline: 'Your neighbourhood supermarket – now in 3D',
      lang_btn: 'عربي', theme_dark: 'Dark mode', theme_light: 'Light mode', search_ph: 'Search products, brands…',
      login: 'Log in', signup: 'Sign up', logout: 'Log out', enter_store: 'Enter the store', enter_hint: 'Walk the aisles, fill your cart and pay at the cashier.',
      login_needed: 'Log in or sign up to enter the store.',
      info_title: 'Why J&A Supermarket', info_1: 'Walk a real 3D supermarket from your phone or computer',
      info_2: 'Fresh products from Lebanese and international brands', info_3: 'Close-to-expiry products are on sale automatically',
      info_4: 'Pay cash on delivery, with Whish or with your J&A wallet', info_5: 'Earn points with your J&A card on every order',
      hours: 'Open every day · 8:00 – 22:00', delivery: 'Delivery in Beirut and Mount Lebanon',
      reviews_title: 'What our customers say', reviews_none: 'No reviews yet – be the first after your first order.',
      reviews_avg: '{avg} / 5 from {n} reviews',
      about: 'About', contact: 'Contact us', report: 'Report a problem',
      about_text: 'J&A Supermarket is a family supermarket that you can visit online in 3D. Walk the aisles, pick the products you want and we deliver them to your door.',
      contact_phone: 'Phone', contact_address: 'Address', contact_address_v: 'Hamra Street, Beirut, Lebanon', contact_hours: 'Hours',
      rights: '© 2026 J&A Supermarket – school project',
      // login / sign up
      login_title: 'Welcome back', login_who: 'Name or phone number', password: 'Password', show_pw: 'Show password',
      forgot: 'Forgot password?', no_account: 'No account yet?', have_account: 'Already have an account?',
      signup_title: 'Create your account', full_name: 'Full name', phone: 'Phone number', phone2: 'Other number', optional: 'optional',
      email: 'Email', address: 'Address', use_location: 'Use my current location', locating: 'Finding your location…',
      location_ok: 'Location saved ({lat}, {lng})', location_fail: 'Could not get your location. Type your address.', view_map: 'View on map',
      area: 'Area', street: 'Street', building: 'Building', password2: 'Confirm password',
      sec_q: 'Security question', sec_q_help: 'Used if you forget your password.', sec_a: 'Your answer', choose: 'Choose…',
      signup_btn: 'Create account', claimed: 'Your old J&A card was found – your points are kept.',
      // forgot
      forgot_title: 'Reset your password', forgot_step1: 'Enter the phone number of your account.', next: 'Next',
      new_password: 'New password', reset_btn: 'Save new password', back: 'Back',
      // after login
      hello: 'Hello, {name}', profile: 'Profile', orders: 'Order history', wallet: 'Wallet', review: 'Review',
      card: 'J&A card', points: 'Points', points_worth: 'worth {v}', level: 'Level', member_since: 'Member since',
      wallet_balance: 'Wallet balance', last_order: 'Last order', none: 'None yet',
      // profile
      my_details: 'My details', my_card: 'My J&A card', next_level: '{n} points to {tier}', top_level: 'Top level reached',
      // orders
      no_orders: 'You have no orders yet. Enter the store to start shopping.', order_n: 'Order #{id}',
      items: 'items', total: 'Total', status_pending: 'Pending', status_paid: 'Paid', status_delivered: 'Delivered', status_cancelled: 'Cancelled',
      pay_cod: 'Cash on delivery', pay_whish: 'Whish Money', pay_wallet: 'J&A wallet',
      returned: '{n} returned', return_btn: 'Return items', return_title: 'Return items from order #{id}',
      return_help: 'Choose how many of each product you give back. The money goes to your J&A wallet.',
      return_days: 'Returns are possible for {d} days after delivery. Sale products can’t be returned.', sale_no_return: 'sale – no return', return_until: 'You can return products until {d}.', return_confirm: 'Return and refund',
      return_done: '{v} was added to your wallet.', return_none: 'Choose at least one product.',
      change_note: 'Change {v} went to your wallet', write_review: 'Write a review', reviewed: 'Reviewed ✓',
      // wallet
      wallet_title: 'My J&A wallet', wallet_card: 'J&A WALLET', wallet_only: 'Only for J&A Supermarket',
      add_money: 'Add money', amount: 'Amount ($)', add_btn: 'Add to wallet', added: '{v} was added to your wallet.',
      wallet_history: 'History', wallet_empty: 'No money movements yet.',
      wt_topup: 'Added', wt_cashier: 'Cashier', wt_payment: 'Paid',
      wallet_in_title: 'How money gets into your wallet',
      wallet_in_change: 'Change from your receipt', wallet_in_change_d: 'Pay cash and the change is added: $100 for $99 → $1 here.',
      wallet_in_cashier: 'At the cashier', wallet_in_cashier_d: 'Ask the cashier "add this amount to my card" – you pay it with your order.',
      wallet_in_return: 'Returns', wallet_in_return_d: 'Products you return are refunded here.', wt_change: 'Change', wt_refund: 'Refund', wt_adjust: 'Adjusted',
      wallet_how: 'Money comes back here when you return products, and the change when you pay cash (pay $100 for $99 → $1 here).',
      // review
      review_title: 'Review your purchase', review_only: 'You can review an order after you buy it.',
      review_order: 'Order', rating: 'Rating', comment: 'Your review', comment_ph: 'How was the store, the products and the delivery?',
      send_review: 'Send review', review_sent: 'Thank you for your review!', all_reviewed: 'You reviewed all your orders. Thank you!',
      // report
      report_title: 'Report a problem', report_topic: 'Topic', topic_store: 'The 3D store', topic_order: 'An order',
      topic_account: 'My account', topic_other: 'Something else', report_msg: 'What happened?', report_contact: 'How can we reach you?',
      report_name: 'Your name', send: 'Send', report_sent: 'Thank you – the staff will check it.',
      // search
      search_none: 'No products found.', on_sale: 'Sale -{p}%', in_stock: '{n} in stock', search_login: 'Log in to buy',
      // misc
      close: 'Close', loading: 'Loading…', welcome_back: 'Welcome back, {name}!', signed_up: 'Welcome to J&A Supermarket, {name}!',
      logged_out: 'You are logged out.', error: 'Something went wrong. Try again.',
    },
    ar: {
      account_created: 'حسابك جاهز – سجّل الدخول الآن.',
      phone_taken: 'هذا الرقم مستخدم بالفعل.', login_q: 'تسجيل الدخول؟', staff_login: 'دخول الموظفين',
      track_title: 'تتبّع الطلب', track_step: 'الخطوة {n} من 4', track_cancelled: 'تم إلغاء هذا الطلب.',
      track_placed: 'تم الطلب', track_placed_d: 'استلمنا طلبك', track_placed_now: 'نحضّر طلبك',
      track_packed: 'تم التغليف', track_packed_d: 'تم تجهيز الأكياس', track_packed_now: 'طلبك مغلّف وجاهز',
      track_on_the_way: 'في الطريق', track_on_the_way_d: 'السائق استلم الطلب', track_on_the_way_now: 'السائق استلم طلبك',
      track_delivered: 'تم التوصيل', track_delivered_d: 'عند بابك', track_delivered_now: 'تم التوصيل – بالهناء!',
      status_packed: 'مغلّف', status_on_the_way: 'في الطريق',
      supermarket: 'سوبرماركت', tap_logo: 'اضغط على الشعار لتدخل المتجر ثلاثي الأبعاد', see_more: 'المزيد',
      f1_t: 'متجر حقيقي ثلاثي الأبعاد', f2_t: 'ركن التخفيضات', f3_t: 'محفظة J&A', f4_t: 'نقاط مع كل طلب',
      sale_title: 'اليوم في ركن التخفيضات', sale_sub: 'منتجات قريبة من انتهاء الصلاحية بسعر أقل – تتجدد كل يوم.',
      sale_none: 'لا توجد تخفيضات اليوم – عد غدًا.', help: 'المساعدة',
      report_help: 'هل هناك مشكلة في المتجر أو في طلب أو في حسابك؟ أخبرنا.', pw_help: '6 أحرف على الأقل',
      store_name: 'سوبرماركت J&A', tagline: 'سوبرماركت الحي – الآن بتقنية ثلاثية الأبعاد',
      lang_btn: 'English', theme_dark: 'الوضع الداكن', theme_light: 'الوضع الفاتح', search_ph: 'ابحث عن منتج أو ماركة…',
      login: 'تسجيل الدخول', signup: 'إنشاء حساب', logout: 'تسجيل الخروج', enter_store: 'ادخل إلى المتجر', enter_hint: 'تجوّل بين الرفوف، املأ عربتك وادفع عند الصندوق.',
      login_needed: 'سجّل الدخول أو أنشئ حسابًا لتدخل المتجر.',
      info_title: 'لماذا سوبرماركت J&A', info_1: 'تجوّل في سوبرماركت حقيقي ثلاثي الأبعاد من هاتفك أو حاسوبك',
      info_2: 'منتجات طازجة من ماركات لبنانية وعالمية', info_3: 'المنتجات القريبة من انتهاء الصلاحية عليها حسم تلقائي',
      info_4: 'ادفع نقدًا عند التوصيل أو عبر Whish أو من محفظة J&A', info_5: 'اجمع النقاط ببطاقة J&A مع كل طلب',
      hours: 'مفتوح يوميًا · 8:00 – 22:00', delivery: 'توصيل إلى بيروت وجبل لبنان',
      reviews_title: 'آراء زبائننا', reviews_none: 'لا توجد آراء بعد – كن أول من يكتب رأيه بعد أول طلب.',
      reviews_avg: '{avg} / 5 من {n} آراء',
      about: 'من نحن', contact: 'اتصل بنا', report: 'الإبلاغ عن مشكلة',
      about_text: 'سوبرماركت J&A هو سوبرماركت عائلي يمكنك زيارته عبر الإنترنت بتقنية ثلاثية الأبعاد. تجوّل بين الرفوف، اختر ما تريد ونوصله إلى باب بيتك.',
      contact_phone: 'الهاتف', contact_address: 'العنوان', contact_address_v: 'شارع الحمرا، بيروت، لبنان', contact_hours: 'ساعات العمل',
      rights: '© 2026 سوبرماركت J&A – مشروع مدرسي',
      login_title: 'أهلًا بعودتك', login_who: 'الاسم أو رقم الهاتف', password: 'كلمة المرور', show_pw: 'إظهار كلمة المرور',
      forgot: 'نسيت كلمة المرور؟', no_account: 'ليس لديك حساب؟', have_account: 'لديك حساب بالفعل؟',
      signup_title: 'أنشئ حسابك', full_name: 'الاسم الكامل', phone: 'رقم الهاتف', phone2: 'رقم آخر', optional: 'اختياري',
      email: 'البريد الإلكتروني', address: 'العنوان', use_location: 'استخدم موقعي الحالي', locating: 'جارٍ تحديد موقعك…',
      location_ok: 'تم حفظ الموقع ({lat}، {lng})', location_fail: 'تعذّر تحديد موقعك. اكتب عنوانك.', view_map: 'عرض على الخريطة',
      area: 'المنطقة', street: 'الشارع', building: 'المبنى', password2: 'تأكيد كلمة المرور',
      sec_q: 'سؤال الأمان', sec_q_help: 'يُستخدم إذا نسيت كلمة المرور.', sec_a: 'جوابك', choose: 'اختر…',
      signup_btn: 'إنشاء الحساب', claimed: 'وجدنا بطاقة J&A القديمة الخاصة بك – نقاطك محفوظة.',
      forgot_title: 'إعادة تعيين كلمة المرور', forgot_step1: 'أدخل رقم الهاتف الخاص بحسابك.', next: 'التالي',
      new_password: 'كلمة المرور الجديدة', reset_btn: 'حفظ كلمة المرور الجديدة', back: 'رجوع',
      hello: 'مرحبًا، {name}', profile: 'الملف الشخصي', orders: 'سجل الطلبات', wallet: 'المحفظة', review: 'التقييم',
      card: 'بطاقة J&A', points: 'النقاط', points_worth: 'قيمتها {v}', level: 'المستوى', member_since: 'عضو منذ',
      wallet_balance: 'رصيد المحفظة', last_order: 'آخر طلب', none: 'لا يوجد بعد',
      my_details: 'معلوماتي', my_card: 'بطاقة J&A الخاصة بي', next_level: '{n} نقطة للوصول إلى {tier}', top_level: 'وصلت إلى أعلى مستوى',
      no_orders: 'لا توجد طلبات بعد. ادخل المتجر لتبدأ التسوق.', order_n: 'طلب رقم {id}',
      items: 'منتجات', total: 'المجموع', status_pending: 'قيد الانتظار', status_paid: 'مدفوع', status_delivered: 'تم التوصيل', status_cancelled: 'ملغى',
      pay_cod: 'الدفع عند التوصيل', pay_whish: 'Whish Money', pay_wallet: 'محفظة J&A',
      returned: 'أُرجع {n}', return_btn: 'إرجاع منتجات', return_title: 'إرجاع منتجات من الطلب رقم {id}',
      return_help: 'اختر عدد كل منتج تريد إرجاعه. يُضاف المبلغ إلى محفظة J&A.',
      return_days: 'يمكن الإرجاع خلال {d} أيام بعد التوصيل. لا يمكن إرجاع منتجات الحسومات.', sale_no_return: 'حسم – لا يُرجع', return_until: 'يمكنك الإرجاع حتى {d}.', return_confirm: 'إرجاع واسترداد المبلغ',
      return_done: 'تمت إضافة {v} إلى محفظتك.', return_none: 'اختر منتجًا واحدًا على الأقل.',
      change_note: 'الباقي {v} أُضيف إلى محفظتك', write_review: 'اكتب تقييمًا', reviewed: 'تم التقييم ✓',
      wallet_title: 'محفظة J&A الخاصة بي', wallet_card: 'محفظة J&A', wallet_only: 'خاصة بسوبرماركت J&A فقط',
      add_money: 'إضافة رصيد', amount: 'المبلغ ($)', add_btn: 'أضف إلى المحفظة', added: 'تمت إضافة {v} إلى محفظتك.',
      wallet_history: 'السجل', wallet_empty: 'لا توجد حركات بعد.',
      wt_topup: 'إضافة', wt_cashier: 'الصندوق', wt_payment: 'دفع',
      wallet_in_title: 'كيف يدخل المال إلى محفظتك',
      wallet_in_change: 'الباقي من الإيصال', wallet_in_change_d: 'ادفع نقدًا فيُضاف الباقي: 100$ عن 99$ ← 1$ هنا.',
      wallet_in_cashier: 'عند الصندوق', wallet_in_cashier_d: 'اطلب من الكاشير "أضف هذا المبلغ إلى بطاقتي" – وتدفعه مع طلبك.',
      wallet_in_return: 'الإرجاع', wallet_in_return_d: 'المنتجات التي ترجعها يُعاد ثمنها إلى هنا.', wt_change: 'باقي', wt_refund: 'استرداد', wt_adjust: 'تعديل',
      wallet_how: 'يعود المال إلى هنا عند إرجاع المنتجات، وكذلك الباقي عند الدفع نقدًا (تدفع 100$ عن 99$ → 1$ هنا).',
      review_title: 'قيّم مشترياتك', review_only: 'يمكنك تقييم الطلب بعد شرائه.',
      review_order: 'الطلب', rating: 'التقييم', comment: 'رأيك', comment_ph: 'كيف كان المتجر والمنتجات والتوصيل؟',
      send_review: 'أرسل التقييم', review_sent: 'شكرًا على تقييمك!', all_reviewed: 'لقد قيّمت جميع طلباتك. شكرًا!',
      report_title: 'الإبلاغ عن مشكلة', report_topic: 'الموضوع', topic_store: 'المتجر ثلاثي الأبعاد', topic_order: 'طلب',
      topic_account: 'حسابي', topic_other: 'موضوع آخر', report_msg: 'ماذا حدث؟', report_contact: 'كيف نتواصل معك؟',
      report_name: 'اسمك', send: 'إرسال', report_sent: 'شكرًا – سيتحقق الموظفون من الأمر.',
      search_none: 'لا توجد منتجات.', on_sale: 'حسم {p}%', in_stock: '{n} متوفر', search_login: 'سجّل الدخول للشراء',
      close: 'إغلاق', loading: 'جارٍ التحميل…', welcome_back: 'أهلًا بعودتك، {name}!', signed_up: 'أهلًا بك في سوبرماركت J&A، {name}!',
      logged_out: 'تم تسجيل الخروج.', error: 'حدث خطأ. حاول مرة أخرى.',
    },
  };

  // messages that come from the server (English) -> Arabic
  const SERVER_AR = {
    'Enter your full name.': 'أدخل اسمك الكامل.', 'Enter a valid phone number.': 'أدخل رقم هاتف صحيحًا.',
    'The other number is not valid.': 'الرقم الآخر غير صحيح.', 'The email is not valid.': 'البريد الإلكتروني غير صحيح.',
    'Enter your area, street and building.': 'أدخل المنطقة والشارع والمبنى.',
    'The password needs at least 6 characters.': 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.',
    'The two passwords are not the same.': 'كلمتا المرور غير متطابقتين.',
    'Choose a security question and write the answer.': 'اختر سؤال الأمان واكتب الجواب.',
    'This phone number already has an account. Log in instead.': 'هذا الرقم لديه حساب بالفعل. سجّل الدخول.',
    'This number is already in use. Log in?': 'هذا الرقم مستخدم بالفعل. تسجيل الدخول؟',
    'Too many wrong tries. Wait 5 minutes and try again.': 'محاولات خاطئة كثيرة. انتظر 5 دقائق ثم حاول مجددًا.',
    'Enter your name or phone and your password.': 'أدخل اسمك أو رقم هاتفك وكلمة المرور.',
    'More than one account has this name. Log in with your phone number.': 'هناك أكثر من حساب بهذا الاسم. سجّل الدخول برقم هاتفك.',
    'Wrong name/phone or password.': 'الاسم/الهاتف أو كلمة المرور غير صحيحة.',
    'No account with this phone number.': 'لا يوجد حساب بهذا الرقم.',
    'Too many wrong answers. Wait 5 minutes and try again.': 'إجابات خاطئة كثيرة. انتظر 5 دقائق ثم حاول مجددًا.',
    'The answer is not correct.': 'الجواب غير صحيح.', 'Please log in first.': 'سجّل الدخول أولًا.',
    'Choose what you want to return.': 'اختر ما تريد إرجاعه.', 'Not enough money in your wallet.': 'لا يوجد رصيد كافٍ في محفظتك.',
    'You can only review an order you bought.': 'يمكنك تقييم الطلبات التي اشتريتها فقط.',
    'You already reviewed this order.': 'لقد قيّمت هذا الطلب بالفعل.', 'Choose 1 to 5 stars.': 'اختر من 1 إلى 5 نجوم.',
    'Write a few words.': 'اكتب بضع كلمات.', 'Describe the problem in a few words.': 'صف المشكلة ببضع كلمات.',
    'Enter an amount between $1 and $1000.': 'أدخل مبلغًا بين 1$ و1000$.',
  };
  const QUESTIONS_AR = {
    first_school: 'ما اسم مدرستك الأولى؟', pet: 'ما اسم أول حيوان أليف لديك؟', city_born: 'في أي مدينة وُلدت؟',
    best_friend: 'ما اسم صديقك المفضل في الطفولة؟', mother_name: 'ما الاسم الأول لوالدتك؟',
  };

  let lang = 'en';
  try { lang = localStorage.getItem('ja_lang') === 'ar' ? 'ar' : 'en'; } catch {}

  const fill = (s, v = {}) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
  window.t = (key, vars) => fill((T[lang] && T[lang][key]) ?? T.en[key] ?? key, vars);
  window.tServer = msg => lang === 'ar' ? (SERVER_AR[msg] || msg) : msg;
  window.tQuestion = (key, en) => lang === 'ar' ? (QUESTIONS_AR[key] || en) : en;
  window.getLang = () => lang;

  window.applyI18n = (root = document) => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    root.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
    root.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); el.setAttribute('aria-label', el.title); });
  };
  window.setLang = l => {
    lang = l === 'ar' ? 'ar' : 'en';
    try { localStorage.setItem('ja_lang', lang); } catch {}
    applyI18n();
    document.dispatchEvent(new CustomEvent('langchange'));
  };
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
})();
