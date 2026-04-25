/**
 * Background Service Worker for Chrome Extension
 * Handles extension icon click to open assistant directly
 */

chrome.runtime.onInstalled.addListener(() => {
  console.log('AI Research Assistant v2.0 installed');
});

// Open assistant directly when extension icon is clicked
chrome.action.onClicked.addListener((tab) => {
  const assistantUrl = chrome.runtime.getURL('assistant.html');
  chrome.tabs.create({ url: assistantUrl });
});
