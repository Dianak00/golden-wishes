function displayText(value) {
 if (typeof value !== 'string') return '';
 const text = value.trim();
 return text && !['undefined', 'null'].includes(text.toLowerCase()) ? text : '';
}

function pathFileName(path) {
 return displayText(displayText(path).split(/[\\/]/).pop());
}

export function pendingAssetFileName(operation) {
 const kind = displayText(operation?.kind);
 if (kind === 'replace') {
  return displayText(operation?.file_name) || pathFileName(operation?.new_path);
 }
 if (kind === 'delete') {
  return displayText(operation?.file_name) || pathFileName(operation?.expected_old_path);
 }
 return displayText(operation?.file_name)
  || pathFileName(operation?.new_path)
  || pathFileName(operation?.expected_old_path);
}

export function formatPendingAssetOperation(operation) {
 const phase = displayText(operation?.phase) || 'awaiting recovery';
 const fileName = pendingAssetFileName(operation);

 if (operation?.kind === 'replace') {
  return `Replacement upload${fileName ? `: ${fileName}` : ''} · ${phase}`;
 }
 if (operation?.kind === 'delete') {
  return `Delete asset${fileName ? `: ${fileName}` : ''} · ${phase}`;
 }
 if (operation?.kind === 'orphan') {
  const uploadedFile = pathFileName(operation?.storage_path);
  return `Unlinked upload${uploadedFile ? `: ${uploadedFile}` : ''} · ${phase}`;
 }
 return `Asset operation · ${phase}`;
}

export function formatPendingCleanup(item) {
 const cleanupLabels = {
  replace: 'Replacement cleanup',
  delete: 'Deletion cleanup',
  orphan: 'Upload cleanup',
 };
 const kind = displayText(item?.operation_kind);
 const label = cleanupLabels[kind] || 'Asset cleanup';
 const fileName = pathFileName(item?.cleanup_path);
 const state = displayText(item?.cleanup_state) || 'status unavailable';
 return `${label}${fileName ? `: ${fileName}` : ''} · ${state}`;
}
