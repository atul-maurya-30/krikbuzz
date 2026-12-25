export function handleKbTabKeyDown(event, tabs, selectedId, onSelect, idPrefix) {
  const selectedIndex = tabs.findIndex((tab) => tab.id === selectedId);
  let nextIndex = selectedIndex;

  if (event.key === 'ArrowRight') nextIndex = (selectedIndex + 1) % tabs.length;
  else if (event.key === 'ArrowLeft') nextIndex = (selectedIndex - 1 + tabs.length) % tabs.length;
  else if (event.key === 'Home') nextIndex = 0;
  else if (event.key === 'End') nextIndex = tabs.length - 1;
  else return;

  event.preventDefault();
  const nextTab = tabs[nextIndex];
  onSelect(nextTab.id);
  document.getElementById(`${idPrefix}-${nextTab.id}`)?.focus();
}
