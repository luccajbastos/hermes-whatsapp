// Hermes' API answers 403 to any browser Origin not in API_SERVER_CORS_ORIGINS, and the
// extension's requests carry chrome-extension://<id>. Strip Origin from OUR requests only,
// to the hosts of the configured agents.
export const ORIGIN_RULE_ID = 1;

const hostOf = (url: string) => { try { return new URL(url).hostname; } catch { return null; } };

export function originRule(extensionId: string, baseUrls: string[]): chrome.declarativeNetRequest.Rule {
  const hosts = [...new Set(baseUrls.map(hostOf).filter((h): h is string => !!h))];
  return {
    id: ORIGIN_RULE_ID,
    priority: 1,
    action: {
      type: "modifyHeaders" as chrome.declarativeNetRequest.RuleActionType,
      requestHeaders: [{ header: "origin", operation: "remove" as chrome.declarativeNetRequest.HeaderOperation }],
    },
    condition: {
      initiatorDomains: [extensionId],
      requestDomains: hosts.length ? hosts : ["invalid.invalid"],
      resourceTypes: ["xmlhttprequest", "other"] as chrome.declarativeNetRequest.ResourceType[],
    },
  };
}
