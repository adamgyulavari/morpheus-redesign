import * as migration_20261007_231747_initial from './20261007_231747_initial';
import * as migration_20261007_234934_ui_not_found from './20261007_234934_ui_not_found';
import * as migration_20261008_001030_seo_redirects from './20261008_001030_seo_redirects';
import * as migration_20261010_233009_s3_object_key from './20261010_233009_s3_object_key';
import * as migration_20261011_133053_accounts from './20261011_133053_accounts';
import * as migration_20261011_133108_drop_user_role from './20261011_133108_drop_user_role';
import * as migration_20261011_190535_login_codes from './20261011_190535_login_codes';
import * as migration_20261011_214820_rooms_sessions from './20261011_214820_rooms_sessions';
import * as migration_20261011_215504_booking_note from './20261011_215504_booking_note';
import * as migration_20261012_061100_room_booking_permission from './20261012_061100_room_booking_permission';
import * as migration_20261013_014650_applications from './20261013_014650_applications';
import * as migration_20261013_021132_workshop_cutoff_job from './20261013_021132_workshop_cutoff_job';
import * as migration_20261013_025650_signup_pages from './20261013_025650_signup_pages';
import * as migration_20261013_030125_remove_static_dates from './20261013_030125_remove_static_dates';
import * as migration_20261014_014745_workshop_defaults from './20261014_014745_workshop_defaults';
import * as migration_20261014_051509_signup_mode from './20261014_051509_signup_mode';
import * as migration_20261014_051547_remove_signup_enabled from './20261014_051547_remove_signup_enabled';
import * as migration_20261014_151220_applications_course from './20261014_151220_applications_course';
import * as migration_20261014_161157_payments from './20261014_161157_payments';
import * as migration_20261014_161500_held_in_unique_indexes from './20261014_161500_held_in_unique_indexes';
import * as migration_20261014_162000_aszf_page from './20261014_162000_aszf_page';
import * as migration_20261014_185611_online_payments from './20261014_185611_online_payments';
import * as migration_20261014_214947_drop_expire_orders from './20261014_214947_drop_expire_orders';
import * as migration_20261016_194816_payment_open_status from './20261016_194816_payment_open_status';
import * as migration_20261017_003904_invoices from './20261017_003904_invoices';
import * as migration_20261017_013547_drop_credit from './20261017_013547_drop_credit';
import * as migration_20261017_015357_session_code from './20261017_015357_session_code';
import * as migration_20261017_021712_course_payment from './20261017_021712_course_payment';
import * as migration_20261017_023534_group_payment_options from './20261017_023534_group_payment_options';
import * as migration_20261017_025423_monthly_billing from './20261017_025423_monthly_billing';
import * as migration_20261019_170346_email_texts from './20261019_170346_email_texts';
import * as migration_20261019_182112_facebook_sync from './20261019_182112_facebook_sync';
import * as migration_20261019_202633_refund_note from './20261019_202633_refund_note';
import * as migration_20261019_225500_ui_texts from './20261019_225500_ui_texts';
import * as migration_20261020_000234_show_booking from './20261020_000234_show_booking';
import * as migration_20261020_003021_show_rooms from './20261020_003021_show_rooms';
import * as migration_20261020_014055_guest_role from './20261020_014055_guest_role';
import * as migration_20261020_014320_show_tickets from './20261020_014320_show_tickets';
import * as migration_20261020_015052_public_ids from './20261020_015052_public_ids';
import * as migration_20261020_120000_show_booking_texts from './20261020_120000_show_booking_texts';
import * as migration_20261020_130117_tarsulat from './20261020_130117_tarsulat';
import * as migration_20261021_184054_google_login from './20261021_184054_google_login';
import * as migration_20261021_230000_ui_texts_account from './20261021_230000_ui_texts_account';
import * as migration_20261024_144626_home_hero_photos from './20261024_144626_home_hero_photos';
import * as migration_20261101_125147_footer_terms_link from './20261101_125147_footer_terms_link';
import * as migration_20261101_135633_repertoire_subgroups from './20261101_135633_repertoire_subgroups';
import * as migration_20261101_170000_repertoire_filter_texts from './20261101_170000_repertoire_filter_texts';
import * as migration_20261101_200000_account_productions_texts from './20261101_200000_account_productions_texts';
import * as migration_20261101_212529_calendar_token from './20261101_212529_calendar_token';
import * as migration_20261101_220000_calendar_texts from './20261101_220000_calendar_texts';
import * as migration_20261104_222608_site_share_image from './20261104_222608_site_share_image';
import * as migration_20261105_225054_page_noindex from './20261105_225054_page_noindex';
import * as migration_20261105_233548_faq_block from './20261105_233548_faq_block';
import * as migration_20261105_233847_mcp_api_keys from './20261105_233847_mcp_api_keys';
import * as migration_20261109_173425_show_sold_out from './20261109_173425_show_sold_out';
import * as migration_20261109_173500_sold_out_text from './20261109_173500_sold_out_text';
import * as migration_20261110_180248_complimentary_tickets from './20261110_180248_complimentary_tickets';
import * as migration_20261113_105953_student_workshop_price from './20261113_105953_student_workshop_price';
import * as migration_20261206_115541_seating from './20261206_115541_seating';
import * as migration_20261206_140000_ticket_texts from './20261206_140000_ticket_texts';
import * as migration_20261206_160000_show_bookings_repeat from './20261206_160000_show_bookings_repeat';
import * as migration_20261207_210000_invite_video_youtube from './20261207_210000_invite_video_youtube';
import * as migration_20261212_105534_coupons from './20261212_105534_coupons';
import * as migration_20261212_110803_show_max_per_booking from './20261212_110803_show_max_per_booking';
import * as migration_20261212_145951_payment_link_job from './20261212_145951_payment_link_job';
import * as migration_20261212_160000_show_pair_texts from './20261212_160000_show_pair_texts';
import * as migration_20261214_193809_venue_address from './20261214_193809_venue_address';
import * as migration_20261215_171234_price_categories from './20261215_171234_price_categories';
import * as migration_20261215_180000_price_category_texts from './20261215_180000_price_category_texts';
import * as migration_20261215_190000_cheap_wish_text from './20261215_190000_cheap_wish_text';
import * as migration_20261220_200000_picked_show_text from './20261220_200000_picked_show_text';
import * as migration_20261223_120000_general_seating_text from './20261223_120000_general_seating_text';

export const migrations = [
  {
    up: migration_20261007_231747_initial.up,
    down: migration_20261007_231747_initial.down,
    name: '20261007_231747_initial',
  },
  {
    up: migration_20261007_234934_ui_not_found.up,
    down: migration_20261007_234934_ui_not_found.down,
    name: '20261007_234934_ui_not_found',
  },
  {
    up: migration_20261008_001030_seo_redirects.up,
    down: migration_20261008_001030_seo_redirects.down,
    name: '20261008_001030_seo_redirects',
  },
  {
    up: migration_20261010_233009_s3_object_key.up,
    down: migration_20261010_233009_s3_object_key.down,
    name: '20261010_233009_s3_object_key',
  },
  {
    up: migration_20261011_133053_accounts.up,
    down: migration_20261011_133053_accounts.down,
    name: '20261011_133053_accounts',
  },
  {
    up: migration_20261011_133108_drop_user_role.up,
    down: migration_20261011_133108_drop_user_role.down,
    name: '20261011_133108_drop_user_role',
  },
  {
    up: migration_20261011_190535_login_codes.up,
    down: migration_20261011_190535_login_codes.down,
    name: '20261011_190535_login_codes',
  },
  {
    up: migration_20261011_214820_rooms_sessions.up,
    down: migration_20261011_214820_rooms_sessions.down,
    name: '20261011_214820_rooms_sessions',
  },
  {
    up: migration_20261011_215504_booking_note.up,
    down: migration_20261011_215504_booking_note.down,
    name: '20261011_215504_booking_note',
  },
  {
    up: migration_20261012_061100_room_booking_permission.up,
    down: migration_20261012_061100_room_booking_permission.down,
    name: '20261012_061100_room_booking_permission',
  },
  {
    up: migration_20261013_014650_applications.up,
    down: migration_20261013_014650_applications.down,
    name: '20261013_014650_applications',
  },
  {
    up: migration_20261013_021132_workshop_cutoff_job.up,
    down: migration_20261013_021132_workshop_cutoff_job.down,
    name: '20261013_021132_workshop_cutoff_job',
  },
  {
    up: migration_20261013_025650_signup_pages.up,
    down: migration_20261013_025650_signup_pages.down,
    name: '20261013_025650_signup_pages',
  },
  {
    up: migration_20261013_030125_remove_static_dates.up,
    down: migration_20261013_030125_remove_static_dates.down,
    name: '20261013_030125_remove_static_dates',
  },
  {
    up: migration_20261014_014745_workshop_defaults.up,
    down: migration_20261014_014745_workshop_defaults.down,
    name: '20261014_014745_workshop_defaults',
  },
  {
    up: migration_20261014_051509_signup_mode.up,
    down: migration_20261014_051509_signup_mode.down,
    name: '20261014_051509_signup_mode',
  },
  {
    up: migration_20261014_051547_remove_signup_enabled.up,
    down: migration_20261014_051547_remove_signup_enabled.down,
    name: '20261014_051547_remove_signup_enabled',
  },
  {
    up: migration_20261014_151220_applications_course.up,
    down: migration_20261014_151220_applications_course.down,
    name: '20261014_151220_applications_course',
  },
  {
    up: migration_20261014_161157_payments.up,
    down: migration_20261014_161157_payments.down,
    name: '20261014_161157_payments',
  },
  {
    up: migration_20261014_161500_held_in_unique_indexes.up,
    down: migration_20261014_161500_held_in_unique_indexes.down,
    name: '20261014_161500_held_in_unique_indexes',
  },
  {
    up: migration_20261014_162000_aszf_page.up,
    down: migration_20261014_162000_aszf_page.down,
    name: '20261014_162000_aszf_page',
  },
  {
    up: migration_20261014_185611_online_payments.up,
    down: migration_20261014_185611_online_payments.down,
    name: '20261014_185611_online_payments',
  },
  {
    up: migration_20261014_214947_drop_expire_orders.up,
    down: migration_20261014_214947_drop_expire_orders.down,
    name: '20261014_214947_drop_expire_orders',
  },
  {
    up: migration_20261016_194816_payment_open_status.up,
    down: migration_20261016_194816_payment_open_status.down,
    name: '20261016_194816_payment_open_status',
  },
  {
    up: migration_20261017_003904_invoices.up,
    down: migration_20261017_003904_invoices.down,
    name: '20261017_003904_invoices',
  },
  {
    up: migration_20261017_013547_drop_credit.up,
    down: migration_20261017_013547_drop_credit.down,
    name: '20261017_013547_drop_credit',
  },
  {
    up: migration_20261017_015357_session_code.up,
    down: migration_20261017_015357_session_code.down,
    name: '20261017_015357_session_code',
  },
  {
    up: migration_20261017_021712_course_payment.up,
    down: migration_20261017_021712_course_payment.down,
    name: '20261017_021712_course_payment',
  },
  {
    up: migration_20261017_023534_group_payment_options.up,
    down: migration_20261017_023534_group_payment_options.down,
    name: '20261017_023534_group_payment_options',
  },
  {
    up: migration_20261017_025423_monthly_billing.up,
    down: migration_20261017_025423_monthly_billing.down,
    name: '20261017_025423_monthly_billing',
  },
  {
    up: migration_20261019_170346_email_texts.up,
    down: migration_20261019_170346_email_texts.down,
    name: '20261019_170346_email_texts',
  },
  {
    up: migration_20261019_182112_facebook_sync.up,
    down: migration_20261019_182112_facebook_sync.down,
    name: '20261019_182112_facebook_sync',
  },
  {
    up: migration_20261019_202633_refund_note.up,
    down: migration_20261019_202633_refund_note.down,
    name: '20261019_202633_refund_note',
  },
  {
    up: migration_20261019_225500_ui_texts.up,
    down: migration_20261019_225500_ui_texts.down,
    name: '20261019_225500_ui_texts',
  },
  {
    up: migration_20261020_000234_show_booking.up,
    down: migration_20261020_000234_show_booking.down,
    name: '20261020_000234_show_booking',
  },
  {
    up: migration_20261020_003021_show_rooms.up,
    down: migration_20261020_003021_show_rooms.down,
    name: '20261020_003021_show_rooms',
  },
  {
    up: migration_20261020_014055_guest_role.up,
    down: migration_20261020_014055_guest_role.down,
    name: '20261020_014055_guest_role',
  },
  {
    up: migration_20261020_014320_show_tickets.up,
    down: migration_20261020_014320_show_tickets.down,
    name: '20261020_014320_show_tickets',
  },
  {
    up: migration_20261020_015052_public_ids.up,
    down: migration_20261020_015052_public_ids.down,
    name: '20261020_015052_public_ids',
  },
  {
    up: migration_20261020_120000_show_booking_texts.up,
    down: migration_20261020_120000_show_booking_texts.down,
    name: '20261020_120000_show_booking_texts',
  },
  {
    up: migration_20261020_130117_tarsulat.up,
    down: migration_20261020_130117_tarsulat.down,
    name: '20261020_130117_tarsulat',
  },
  {
    up: migration_20261021_184054_google_login.up,
    down: migration_20261021_184054_google_login.down,
    name: '20261021_184054_google_login',
  },
  {
    up: migration_20261021_230000_ui_texts_account.up,
    down: migration_20261021_230000_ui_texts_account.down,
    name: '20261021_230000_ui_texts_account',
  },
  {
    up: migration_20261024_144626_home_hero_photos.up,
    down: migration_20261024_144626_home_hero_photos.down,
    name: '20261024_144626_home_hero_photos',
  },
  {
    up: migration_20261101_125147_footer_terms_link.up,
    down: migration_20261101_125147_footer_terms_link.down,
    name: '20261101_125147_footer_terms_link',
  },
  {
    up: migration_20261101_135633_repertoire_subgroups.up,
    down: migration_20261101_135633_repertoire_subgroups.down,
    name: '20261101_135633_repertoire_subgroups',
  },
  {
    up: migration_20261101_170000_repertoire_filter_texts.up,
    down: migration_20261101_170000_repertoire_filter_texts.down,
    name: '20261101_170000_repertoire_filter_texts',
  },
  {
    up: migration_20261101_200000_account_productions_texts.up,
    down: migration_20261101_200000_account_productions_texts.down,
    name: '20261101_200000_account_productions_texts',
  },
  {
    up: migration_20261101_212529_calendar_token.up,
    down: migration_20261101_212529_calendar_token.down,
    name: '20261101_212529_calendar_token',
  },
  {
    up: migration_20261101_220000_calendar_texts.up,
    down: migration_20261101_220000_calendar_texts.down,
    name: '20261101_220000_calendar_texts',
  },
  {
    up: migration_20261104_222608_site_share_image.up,
    down: migration_20261104_222608_site_share_image.down,
    name: '20261104_222608_site_share_image',
  },
  {
    up: migration_20261105_225054_page_noindex.up,
    down: migration_20261105_225054_page_noindex.down,
    name: '20261105_225054_page_noindex',
  },
  {
    up: migration_20261105_233548_faq_block.up,
    down: migration_20261105_233548_faq_block.down,
    name: '20261105_233548_faq_block',
  },
  {
    up: migration_20261105_233847_mcp_api_keys.up,
    down: migration_20261105_233847_mcp_api_keys.down,
    name: '20261105_233847_mcp_api_keys',
  },
  {
    up: migration_20261109_173425_show_sold_out.up,
    down: migration_20261109_173425_show_sold_out.down,
    name: '20261109_173425_show_sold_out',
  },
  {
    up: migration_20261109_173500_sold_out_text.up,
    down: migration_20261109_173500_sold_out_text.down,
    name: '20261109_173500_sold_out_text',
  },
  {
    up: migration_20261110_180248_complimentary_tickets.up,
    down: migration_20261110_180248_complimentary_tickets.down,
    name: '20261110_180248_complimentary_tickets',
  },
  {
    up: migration_20261113_105953_student_workshop_price.up,
    down: migration_20261113_105953_student_workshop_price.down,
    name: '20261113_105953_student_workshop_price',
  },
  {
    up: migration_20261206_115541_seating.up,
    down: migration_20261206_115541_seating.down,
    name: '20261206_115541_seating',
  },
  {
    up: migration_20261206_140000_ticket_texts.up,
    down: migration_20261206_140000_ticket_texts.down,
    name: '20261206_140000_ticket_texts',
  },
  {
    up: migration_20261206_160000_show_bookings_repeat.up,
    down: migration_20261206_160000_show_bookings_repeat.down,
    name: '20261206_160000_show_bookings_repeat',
  },
  {
    up: migration_20261207_210000_invite_video_youtube.up,
    down: migration_20261207_210000_invite_video_youtube.down,
    name: '20261207_210000_invite_video_youtube',
  },
  {
    up: migration_20261212_105534_coupons.up,
    down: migration_20261212_105534_coupons.down,
    name: '20261212_105534_coupons',
  },
  {
    up: migration_20261212_110803_show_max_per_booking.up,
    down: migration_20261212_110803_show_max_per_booking.down,
    name: '20261212_110803_show_max_per_booking',
  },
  {
    up: migration_20261212_145951_payment_link_job.up,
    down: migration_20261212_145951_payment_link_job.down,
    name: '20261212_145951_payment_link_job',
  },
  {
    up: migration_20261212_160000_show_pair_texts.up,
    down: migration_20261212_160000_show_pair_texts.down,
    name: '20261212_160000_show_pair_texts',
  },
  {
    up: migration_20261214_193809_venue_address.up,
    down: migration_20261214_193809_venue_address.down,
    name: '20261214_193809_venue_address',
  },
  {
    up: migration_20261215_171234_price_categories.up,
    down: migration_20261215_171234_price_categories.down,
    name: '20261215_171234_price_categories',
  },
  {
    up: migration_20261215_180000_price_category_texts.up,
    down: migration_20261215_180000_price_category_texts.down,
    name: '20261215_180000_price_category_texts',
  },
  {
    up: migration_20261215_190000_cheap_wish_text.up,
    down: migration_20261215_190000_cheap_wish_text.down,
    name: '20261215_190000_cheap_wish_text',
  },
  {
    up: migration_20261220_200000_picked_show_text.up,
    down: migration_20261220_200000_picked_show_text.down,
    name: '20261220_200000_picked_show_text',
  },
  {
    up: migration_20261223_120000_general_seating_text.up,
    down: migration_20261223_120000_general_seating_text.down,
    name: '20261223_120000_general_seating_text',
  },
];
