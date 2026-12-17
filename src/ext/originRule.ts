// Hermes' API answers 403 to any browser Origin not in API_SERVER_CORS_ORIGINS, and the
// extension's requests carry chrome-extension://<id>. Strip Origin from OUR requests only.
export const ORIGIN_RULE_ID = 1;

export function originRule(extensionId: string, baseUrl: string): chrome.declarativeNetRequest.Rule {
  return {
    id: ORIGIN_RULE_ID,
    priority: 1,
    action: {
      type: "modifyHeaders" as chrome.declarativeNetRequest.RuleActionType,
      requestHeaders: [{ header: "origin", operation: "remove" as chrome.declarativeNetRequest.HeaderOperation }],
    },
    condition: {
      initiatorDomains: [extensionId],
      requestDomains: [new URL(baseUrl).hostname],
      resourceTypes: ["xmlhttprequest", "other"] as chrome.declarativeNetRequest.ResourceType[],
    },
  };
}
