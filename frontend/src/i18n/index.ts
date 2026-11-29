import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const STORAGE_KEY = 'geo_civic_lang';

const resources = {
  en: {
    translation: {
      langName: 'English',
      nav: {
        helpCenter: 'Help & FAQs',
        publicStats: 'Public Statistics',
        language: 'Language',
        submitGrievance: 'File Grievance',
        trackGrievance: 'Track Grievance',
      },
      help: {
        badge: 'Citizen Help & Transparency Desk',
        title: 'Help Centre, Process Guide & Contacts',
        subtitle:
          'Everything you need to lodge a village grievance, understand timelines and eligibility rules, and contact Nodal or Appellate authorities.',
        tabs: {
          faqs: 'Searchable FAQs',
          process: 'Redressal Process',
          eligibility: 'Eligibility Guide',
          contacts: 'Contact Us Directory',
        },
        searchPlaceholder: 'Search FAQs by keyword, topic, or rule...',
        allCategories: 'All Categories',
        coveredHeading: 'Covered Grievance Categories',
        excludedHeading: 'Matters Not Taken Up (Exclusions)',
        noResults: 'No matching FAQ items found for this filter.',
      },
      auth: {
        forgotTitle: 'Reset Your Account Password',
        forgotSubtitle:
          'Enter your registered email address to request a single-use password reset link.',
        sendResetLink: 'Request Reset Link',
        resetTitle: 'Choose a New Password',
        resetSubtitle: 'Set a strong password (minimum 8 characters) to regain access.',
        updatePassword: 'Update Password',
        backToLogin: 'Back to Sign In',
      },
    },
  },
  hi: {
    translation: {
      langName: 'हिन्दी',
      nav: {
        helpCenter: 'सहायता व प्रश्न',
        publicStats: 'जन आंकड़े',
        language: 'भाषा',
        submitGrievance: 'शिकायत दर्ज करें',
        trackGrievance: 'शिकायत ट्रैक करें',
      },
      help: {
        badge: 'नागरिक सहायता एवं पारदर्शिता डेस्क',
        title: 'सहायता केंद्र, प्रक्रिया गाइड और संपर्क',
        subtitle:
          'ग्राम शिकायत दर्ज करने, समय-सीमा, पात्रता नियमों और नोडल/अपीलीय अधिकारियों से संपर्क की संपूर्ण जानकारी।',
        tabs: {
          faqs: 'सामान्य प्रश्न (FAQ)',
          process: 'समाधान प्रक्रिया',
          eligibility: 'पात्रता नियम',
          contacts: 'संपर्क निर्देशिका',
        },
        searchPlaceholder: 'कीवर्ड या विषय से प्रश्न खोजें...',
        allCategories: 'सभी श्रेणियां',
        coveredHeading: 'समाधान योग्य शिकायत श्रेणियां',
        excludedHeading: 'अस्वीकार्य विषय (अपवाद)',
        noResults: 'इस खोज से मेल खाने वाला कोई प्रश्न नहीं मिला।',
      },
      auth: {
        forgotTitle: 'पासवर्ड रीसेट करें',
        forgotSubtitle: 'एक-बार उपयोग होने वाला रीसेट लिंक पाने के लिए अपना पंजीकृत ईमेल दर्ज करें।',
        sendResetLink: 'रीसेट लिंक भेजें',
        resetTitle: 'नया पासवर्ड सेट करें',
        resetSubtitle: 'कम से कम 8 अक्षरों का सुरक्षित पासवर्ड चुनें।',
        updatePassword: 'पासवर्ड अपडेट करें',
        backToLogin: 'लॉगिन पर वापस जाएं',
      },
    },
  },
  or: {
    translation: {
      langName: 'ଓଡ଼ିଆ',
      nav: {
        helpCenter: 'ସହାୟତା ଓ ପ୍ରଶ୍ନ',
        publicStats: 'ଜନସାଧାରଣ ତଥ୍ୟ',
        language: 'ଭାଷା',
        submitGrievance: 'ଅଭିଯୋଗ ଦାଖଲ',
        trackGrievance: 'ଅଭିଯୋଗ ଟ୍ରାକ୍',
      },
      help: {
        badge: 'ନାଗରିକ ସହାୟତା ଏବଂ ସ୍ୱଚ୍ଛତା ଡେସ୍କ',
        title: 'ସହାୟତା କେନ୍ଦ୍ର, ପ୍ରକ୍ରିୟା ଏବଂ ଯୋଗାଯୋଗ',
        subtitle:
          'ଗ୍ରାମ ଅଭିଯୋଗ ଦାଖଲ, ସମୟସୀମା, ଯୋଗ୍ୟତା ନିୟମ ଏବଂ ନୋଡାଲ/ଅପିଲ୍ ଅଧିକାରୀଙ୍କ ସମ୍ପୂର୍ଣ୍ଣ ସୂଚନା।',
        tabs: {
          faqs: 'ସାଧାରଣ ପ୍ରଶ୍ନ (FAQ)',
          process: 'ସମାଧାନ ପ୍ରକ୍ରିୟା',
          eligibility: 'ଯୋଗ୍ୟତା ନିୟମ',
          contacts: 'ଯୋଗାଯୋଗ ଠିକଣା',
        },
        searchPlaceholder: 'ଶବ୍ଦ ବା ବିଷୟ ଦ୍ୱାରା ପ୍ରଶ୍ନ ଖୋଜନ୍ତୁ...',
        allCategories: 'ସମସ୍ତ ବର୍ଗ',
        coveredHeading: 'ସମାଧାନଯୋଗ୍ୟ ଅଭିଯୋଗ ବର୍ଗ',
        excludedHeading: 'ଗ୍ରହଣୀୟ ନୁହେଁ (ବାଦ ଦିଆଯାଇଛି)',
        noResults: 'କୌଣସି ମିଳୁଥିବା ପ୍ରଶ୍ନ ମିଳିଲା ନାହିଁ।',
      },
      auth: {
        forgotTitle: 'ପାସୱାର୍ଡ ରିସେଟ୍ କରନ୍ତୁ',
        forgotSubtitle: 'ଏକକ-ବ୍ୟବହାର ରିସେଟ୍ ଲିଙ୍କ୍ ପାଇଁ ପଞ୍ଜୀକୃତ ଇମେଲ୍ ଦିଅନ୍ତୁ।',
        sendResetLink: 'ରିସେଟ୍ ଲିଙ୍କ୍ ପଠାନ୍ତୁ',
        resetTitle: 'ନୂତନ ପାସୱାର୍ଡ ସେଟ୍ କରନ୍ତୁ',
        resetSubtitle: 'ସୁରକ୍ଷିତ ପ୍ରବେଶ ପାଇଁ ଅତିକମରେ 8 ଅକ୍ଷରର ପାସୱାର୍ଡ ଦିଅନ୍ତୁ।',
        updatePassword: 'ପାସୱାର୍ଡ ଅପଡେଟ୍ କରନ୍ତୁ',
        backToLogin: 'ଲଗଇନ୍ କୁ ଫେରନ୍ତୁ',
      },
    },
  },
};

const savedLang =
  typeof window !== 'undefined'
    ? (window.localStorage.getItem(STORAGE_KEY) as 'en' | 'hi' | 'or' | null) || 'en'
    : 'en';

i18n.use(initReactI18next).init({
  resources,
  lng: ['en', 'hi', 'or'].includes(savedLang) ? savedLang : 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export const setPortalLanguage = (lang: 'en' | 'hi' | 'or') => {
  i18n.changeLanguage(lang);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, lang);
  }
};

export default i18n;
