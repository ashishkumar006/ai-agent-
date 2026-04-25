document.addEventListener('DOMContentLoaded', () => {
  const openButton = document.getElementById('openAssistant');
  const toolsInfoButton = document.getElementById('toolsInfoButton');
  const toolsInfoPanel = document.getElementById('toolsInfoPanel');

  const toggleToolsPanel = () => {
    const shouldOpen = toolsInfoPanel.hidden;
    toolsInfoPanel.hidden = !shouldOpen;
    toolsInfoButton.setAttribute('aria-expanded', String(shouldOpen));
  };

  const getAssistantUrl = () => {
    const runtime = globalThis.chrome?.runtime;
    return runtime?.getURL ? runtime.getURL('assistant.html') : 'assistant.html';
  };

  const openAssistantPage = () => {
    const runtime = globalThis.chrome?.runtime;
    const assistantUrl = getAssistantUrl();

    if (runtime?.openOptionsPage) {
      runtime.openOptionsPage(() => {
        window.close();
      });
      return;
    }

    window.open(assistantUrl, '_blank', 'noopener');
    window.close();
  };

  toolsInfoButton.addEventListener('click', toggleToolsPanel);

  openButton.addEventListener('click', () => {
    openAssistantPage();
  });
});
