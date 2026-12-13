// Publikus konfiguráció: csak az API URL és az ellenőrző widget nyilvános azonosítója.
// A Supabase titkos kulcsa SOHA nem kerülhet ide vagy a GitHubra.
window.ZW_CONSUMER_CONFIG = Object.freeze({
  apiUrl: '', // pl. https://PROJEKT.supabase.co/functions/v1/submit-response
  turnstileSiteKey: '', // Cloudflare Turnstile nyilvános site key
  followupEnabled: false, // csak jóváhagyott kutatásban kapcsold be
});
