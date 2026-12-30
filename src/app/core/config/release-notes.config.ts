/**
 * Centralized configuration for the "What's New / Release Notes" notification.
 *
 * Publishing a new release only requires editing this file (and bumping the
 * application version in package.json). The modal implementation, service and
 * persistence logic do not need to change.
 */

export interface ReleaseNoteSection {
  readonly heading: string;
  readonly items: readonly string[];
}

export interface ReleaseNotes {
  readonly version: string;
  /** ISO date (Gregorian); rendered in the Jalali calendar by the modal. */
  readonly releaseDate: string;
  readonly title: string;
  readonly sections: readonly ReleaseNoteSection[];
}

/**
 * The release currently shipped. Bump `version` (and package.json) to trigger
 * the notification again for every user.
 */
export const CURRENT_RELEASE: ReleaseNotes = {
  version: '1.1.0',
  releaseDate: '2026-12-30',
  title: 'امکانات و تغییرات جدید',
  sections: [
   // {
     // heading: 'قابلیت‌های جدید',
//items: [
//'افزودن مدیریت مرخصی تشویقی برای مدیر مرکز.',
      //  'افزودن مدیریت دستگاه‌های معتبر و تأیید درخواست‌های تعویض دستگاه.',
      //  'افزودن گزارش حضور ناقص کارکنان.',
      //  'افزودن گردش کار اصلاح حضور و پیگیری یادآورها.',
    //  ],
  //  },
    {
      heading: 'بهبودها',
      items: [
        'یکپارچه‌سازی ظاهر صفحات شیفت‌ها با استاندارد طراحی مشترک.',
        'بهبود صفحات کارکنان (فهرست، جزئیات و ویرایش) برای هماهنگی با صفحات مرکز.',
        'بهبود بارگذاری نقشه در صفحه محل کار (تلاش مجدد و تشخیص خطا).',
        'نمایش تصویر پروفایل محافظت‌شده در نوار جانبی و گزارش‌ها.',
        'بهبود داشبورد برای نمایش حالت خالی در مرکز بدون کارمند.',
        'استفاده از محدودیت دقت GPS از سرور به‌جای شعاع مجاز.',
      ],
    },
    //{
      //heading: 'رفع اشکال',
      //items: [
       // 'رفع خطاهای کامپایل Angular در صفحات مدیریت شیفت.',
       // 'رفع مشکل نمایش وضعیت شیفت غیرفعال در جزئیات شیفت.',
      //],
   // },
  ],
};