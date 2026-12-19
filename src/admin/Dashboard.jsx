import React, {useCallback, useEffect, useState} from 'react';
import {supabase} from '../lib/supabase';
import {
 formatPendingAssetOperation,
 formatPendingCleanup,
 pendingAssetFileName,
} from './assetOperationLabels';
import './admin.css';
import {prepareMarketing} from './marketingPreparation';
import PinterestCalendar from './PinterestCalendar';
import GumroadCatalog from './GumroadCatalog';

const PRODUCT_FIELDS = 'id,title,slug,description,category,audience,product_type,access_type,price,currency,status,seo_title,seo_description,keywords,created_at,updated_at';
const ASSET_FIELDS = 'id,product_id,file_name,file_type,storage_path,file_size,asset_role,created_at';
const PRODUCT_TYPES = ['GIF', 'MP4', 'PDF', 'Excel', 'Bundle'];
const ACCESS_TYPES = ['free', 'premium'];
const PRIVATE_BUCKET = 'private-products';
const MAX_ASSET_SIZE = 50000000;
const FILE_FORMATS = {
 png: {mime: 'image/png', extension: 'png', extensions: ['png']},
 jpeg: {mime: 'image/jpeg', extension: 'jpg', extensions: ['jpg', 'jpeg']},
 webp: {mime: 'image/webp', extension: 'webp', extensions: ['webp']},
 gif: {mime: 'image/gif', extension: 'gif', extensions: ['gif']},
 mp4: {mime: 'video/mp4', extension: 'mp4', extensions: ['mp4']},
 pdf: {mime: 'application/pdf', extension: 'pdf', extensions: ['pdf']},
 xlsx: {mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', extension: 'xlsx', extensions: ['xlsx']},
 zip: {mime: 'application/zip', extension: 'zip', extensions: ['zip']},
};
const ROLE_FORMATS = {
 cover: ['png', 'jpeg', 'webp'],
 preview: ['png', 'jpeg', 'webp', 'gif', 'mp4'],
 product: {
  GIF: ['gif'],
  MP4: ['mp4'],
  PDF: ['pdf'],
  Excel: ['xlsx'],
  Bundle: ['zip'],
 },
};
const OPERATIONS_STORAGE_KEY = 'golden-wishes-asset-operations';
const configuredAssetManagementMode = import.meta.env.VITE_ASSET_MANAGEMENT_MODE;
const ASSET_MANAGEMENT_MODE = ['disabled', 'smoke', 'enabled'].includes(configuredAssetManagementMode)
 ? configuredAssetManagementMode
 : 'disabled';
const ASSET_MANAGEMENT_SMOKE_PRODUCT_IDS = (import.meta.env.VITE_ASSET_MANAGEMENT_SMOKE_PRODUCT_IDS || '')
 .split(',')
 .map(productId => productId.trim())
 .filter(Boolean);

function assetManagementEnabledForProduct(productId) {
 return ASSET_MANAGEMENT_MODE === 'enabled'
  || (ASSET_MANAGEMENT_MODE === 'smoke'
   && ASSET_MANAGEMENT_SMOKE_PRODUCT_IDS.includes(productId));
}

async function assertAdministrator(session, allowed) {
 if (!session || !allowed) {
  throw new Error('Administrator access is required for product assets.');
 }
 const {data, error} = await supabase.rpc('is_admin');
 if (error) throw new Error(`Could not verify administrator access: ${error.message}`);
 if (data !== true) throw new Error('Administrator permission is no longer available.');
}

function formatFileSize(bytes) {
 const byteCount = Number(bytes);
 if (bytes === null || bytes === undefined || !Number.isFinite(byteCount)) return 'Unknown size';
 if (byteCount < 1024) return `${byteCount} B`;
 const units = ['KB', 'MB', 'GB'];
 let size = byteCount / 1024;
 let unit = 0;
 while (size >= 1024 && unit < units.length - 1) {
  size /= 1024;
  unit += 1;
 }
 return `${size.toFixed(1)} ${units[unit]}`;
}

function isDefinitiveDatabaseError(error) {
 return error?.name === 'PostgrestError'
  && typeof error.code === 'string'
  && /^(22|23|28|42)/.test(error.code);
}

function allowedFormats(role, productType) {
 const formats = role === 'product' ? ROLE_FORMATS.product[productType] : ROLE_FORMATS[role];
 return (formats ?? []).map(format => FILE_FORMATS[format]);
}

function validateAssetFile(file, role, productType) {
 if (!file || file.size <= 0) return {error: 'Choose a file larger than zero bytes.'};
 if (file.size > MAX_ASSET_SIZE) return {error: 'The file must be no larger than 50,000,000 bytes.'};

 const extension = file.name.split('.').pop()?.toLowerCase();
 const format = allowedFormats(role, productType).find(candidate => candidate.extensions.includes(extension));
 if (!format) return {error: 'The file extension is not allowed for this asset role and product type.'};

 const suppliedMime = file.type === 'application/x-zip-compressed' ? 'application/zip' : file.type;
 if (suppliedMime !== format.mime) {
  return {error: `The file MIME type must be ${format.mime}.`};
 }
 return {format};
}

function readStoredAssetOperations() {
 try {
  const parsed = JSON.parse(window.localStorage.getItem(OPERATIONS_STORAGE_KEY) || '[]');
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(operation =>
   operation
   && typeof operation.product_id === 'string'
   && typeof operation.operation_id === 'string'
   && ['replace', 'delete', 'orphan'].includes(operation.kind)
  );
 } catch {
  return [];
 }
}

function storedAssetOperations(productId) {
 return readStoredAssetOperations().filter(operation => operation.product_id === productId);
}

function ProductAssets({product, productType, productTypeChanged, session, allowed, onAssetStateChange}) {
 const [assets, setAssets] = useState([]);
 const [pendingCleanup, setPendingCleanup] = useState([]);
 const [managementAvailable, setManagementAvailable] = useState(false);
 const [operations, setOperations] = useState(() => storedAssetOperations(product.id));
 const [loading, setLoading] = useState(true);
 const [loadFailed, setLoadFailed] = useState(false);
 const [busyAssets, setBusyAssets] = useState({});
 const [uploadingRole, setUploadingRole] = useState('');
 const [assetError, setAssetError] = useState('');
 const [assetSuccess, setAssetSuccess] = useState('');
 const [signedUrls, setSignedUrls] = useState({});
 const [confirmation, setConfirmation] = useState(null);
 const newAssetOperationsEnabled = assetManagementEnabledForProduct(product.id);

 function persistOperations(nextOperations) {
  const allOperations = readStoredAssetOperations()
   .filter(operation => operation.product_id !== product.id)
   .concat(nextOperations);
  window.localStorage.setItem(OPERATIONS_STORAGE_KEY, JSON.stringify(allOperations));
  setOperations(nextOperations);
 }

 function saveOperation(operation) {
  persistOperations([
   ...operations.filter(item => item.operation_id !== operation.operation_id),
   operation,
  ]);
 }

 function removeOperation(operationId) {
  persistOperations(operations.filter(item => item.operation_id !== operationId));
 }

 function setAssetBusy(assetId, isBusy) {
  setBusyAssets(current => ({...current, [assetId]: isBusy}));
 }

 async function assertAssetManagementAvailable() {
  const {error: managementError} = await supabase.rpc('list_pending_asset_cleanup', {
   p_product_id: product.id,
  });
  if (managementError) {
   throw new Error(`Asset Management is unavailable. No replacement or cleanup action was started. ${managementError.message}`);
  }
 }

 const loadAssets = useCallback(async () => {
  setLoading(true);
  setLoadFailed(false);
  setAssetError('');
  try {
   await assertAdministrator(session, allowed);
   const [assetResult, cleanupResult] = await Promise.all([
    supabase.from('assets')
     .select(ASSET_FIELDS)
     .eq('product_id', product.id)
     .order('created_at', {ascending: false}),
    supabase.rpc('list_pending_asset_cleanup', {p_product_id: product.id}),
   ]);
   if (assetResult.error) throw assetResult.error;
   const rows = assetResult.data ?? [];
   setAssets(rows);
   if (cleanupResult.error) {
    setManagementAvailable(false);
    setPendingCleanup([]);
    setAssetError(`Replace, delete, and queued cleanup are unavailable until the Asset Management migration is applied. Existing asset viewing and uploads remain available. ${cleanupResult.error.message}`);
   } else {
    setManagementAvailable(true);
    setPendingCleanup(cleanupResult.data ?? []);
   }
   setLoadFailed(false);
   onAssetStateChange('ready', rows.length > 0);
   return rows;
  } catch (loadError) {
   setAssets([]);
   setLoadFailed(true);
   onAssetStateChange('error', false);
   setAssetError(loadError instanceof Error ? loadError.message : 'Unable to load product assets.');
   return null;
  } finally {
   setLoading(false);
  }
 }, [allowed, onAssetStateChange, product.id, session]);

 useEffect(() => {
  loadAssets();
 }, [loadAssets]);

 useEffect(() => {
  const timers = Object.entries(signedUrls).map(([assetId, link]) => window.setTimeout(() => {
   setSignedUrls(current => {
    if (current[assetId]?.url !== link.url) return current;
    const next = {...current};
    delete next[assetId];
    return next;
   });
  }, Math.max(0, link.expiresAt - Date.now())));
  return () => timers.forEach(window.clearTimeout);
 }, [signedUrls]);

 async function previewAsset(asset) {
  setAssetError('');
  setAssetSuccess('');
  try {
   await assertAdministrator(session, allowed);
   const expiresAt = Date.now() + 60000;
   const {data, error: signedUrlError} = await supabase.storage
    .from(PRIVATE_BUCKET)
    .createSignedUrl(asset.storage_path, 60);
   if (signedUrlError) throw signedUrlError;
   setSignedUrls(current => ({...current, [asset.id]: {url: data.signedUrl, expiresAt}}));
  } catch (previewError) {
   setAssetError(previewError instanceof Error ? previewError.message : 'Unable to create a temporary preview link.');
  }
 }

 async function runRegisteredCleanup(storagePath) {
  await assertAdministrator(session, allowed);
  await assertAssetManagementAvailable();
  const {error: removeError} = await supabase.storage
   .from(PRIVATE_BUCKET)
   .remove([storagePath]);
  if (removeError) {
   throw new Error(`Cleanup is registered but Storage removal failed. Retry cleanup; the path remains protected. ${removeError.message}`);
  }
  const {data, error: completeError} = await supabase.rpc('complete_asset_cleanup', {
   p_storage_path: storagePath,
  });
  if (completeError) {
   throw new Error(`Storage removal returned successfully, but cleanup completion is unconfirmed. Retry safely. ${completeError.message}`);
  }
  if (data !== 'completed') {
   throw new Error('Storage still reports an object at this tombstoned path. Cleanup remains pending; retry after checking Storage.');
  }
  await loadAssets();
 }

 async function registerAndCleanOrphan(storagePath, operationId) {
  await assertAdministrator(session, allowed);
  await assertAssetManagementAvailable();
  const {data: linkedAsset, error: lookupError} = await supabase.from('assets')
   .select('id')
   .eq('storage_path', storagePath)
   .maybeSingle();
  if (lookupError) throw new Error(`Could not verify whether the upload is associated. The object was preserved. ${lookupError.message}`);
  if (linkedAsset) throw new Error('This Storage path is already associated with an asset. It was preserved.');

  const operation = {
   product_id: product.id,
   operation_id: operationId,
   kind: 'orphan',
   phase: 'registering',
   storage_path: storagePath,
  };
  saveOperation(operation);
  const {data, error: registerError} = await supabase.rpc('register_unlinked_asset_upload', {
   p_product_id: product.id,
   p_storage_path: storagePath,
   p_operation_id: operationId,
  });
  if (registerError) {
   throw new Error(`Could not confirm cleanup registration. The uploaded file was preserved. ${registerError.message}`);
  }
  const result = Array.isArray(data) ? data[0] : data;
  if (result?.cleanup_path !== storagePath) {
   throw new Error('Cleanup registration did not return the expected path. The file was preserved.');
  }
  await runRegisteredCleanup(storagePath);
  removeOperation(operationId);
 }

 async function reconcileMetadataFailure(storagePath, expected, insertError, definitive, operationId) {
  let lookup;
  try {
   lookup = await supabase.from('assets')
    .select(ASSET_FIELDS)
    .eq('storage_path', storagePath)
    .maybeSingle();
  } catch (lookupError) {
   setAssetError(`Metadata save could not be verified. The uploaded file was preserved. ${lookupError instanceof Error ? lookupError.message : ''}`.trim());
   return;
  }

  if (lookup.error) {
   setAssetError(`Metadata save could not be verified. The uploaded file was preserved. ${lookup.error.message}`);
   return;
  }

  if (lookup.data) {
   const matches = lookup.data.product_id === product.id
    && lookup.data.file_name === expected.file_name
    && lookup.data.asset_role === expected.asset_role
    && lookup.data.file_type === expected.file_type
    && Number(lookup.data.file_size) === expected.file_size;
   if (matches) {
    removeOperation(operationId);
    setAssetSuccess('Asset metadata was saved and verified.');
    await loadAssets();
   } else {
    setAssetError('A metadata row already references this storage path but does not match this upload. The file was preserved; contact an administrator.');
   }
   return;
  }

  if (!definitive) {
   saveOperation({
    product_id: product.id,
    operation_id: operationId,
    kind: 'orphan',
    phase: 'metadata-uncertain',
    storage_path: storagePath,
   });
   setAssetError(`Metadata save returned an uncertain result. The uploaded file was preserved. Reconcile this operation before retrying. ${insertError.message}`);
   return;
  }

  try {
   const operation = {
    product_id: product.id,
    operation_id: operationId,
    kind: 'orphan',
    phase: 'unlinked',
    storage_path: storagePath,
   };
   saveOperation(operation);
   setConfirmation({kind: 'orphan', operation, reason: 'metadata-failure'});
   setAssetError(`Metadata save failed and no row exists. Confirm whether to register and remove the unlinked upload. ${insertError.message}`);
  } catch (cleanupError) {
   setAssetError(`Metadata save failed and no row exists. The file was preserved unless registered cleanup is confirmed. ${cleanupError instanceof Error ? cleanupError.message : ''}`.trim());
  }
 }

 async function uploadAsset(role, event) {
  const input = event.currentTarget;
  const file = input.files?.[0];
  input.value = '';
  if (!file || uploadingRole || Object.values(busyAssets).some(Boolean)) return;

  setAssetError('');
  setAssetSuccess('');
  const validation = validateAssetFile(file, role, productType);
  if (validation.error) {
   setAssetError(validation.error);
   return;
  }
  if (!globalThis.crypto?.randomUUID) {
   setAssetError('This browser does not support secure UUID generation. Use a current browser over HTTPS or localhost.');
   return;
  }

  setUploadingRole(role);
  let storagePath = '';
  const operationId = globalThis.crypto.randomUUID();
  try {
   await assertAdministrator(session, allowed);
   const {data: draft, error: draftError} = await supabase.from('products')
    .select('id')
    .eq('id', product.id)
    .eq('status', 'draft')
    .maybeSingle();
   if (draftError) throw new Error(`Could not verify that this product is still a draft: ${draftError.message}`);
   if (!draft) throw new Error('This product is no longer a draft. Refresh the dashboard before uploading assets.');

   const format = validation.format;
   storagePath = `${product.id}/${role}/${globalThis.crypto.randomUUID()}.${format.extension}`;
   saveOperation({
    product_id: product.id,
    operation_id: operationId,
    kind: 'orphan',
    phase: 'uploading',
    storage_path: storagePath,
   });
   const {data: uploaded, error: uploadError} = await supabase.storage
    .from(PRIVATE_BUCKET)
    .upload(storagePath, file, {contentType: format.mime, upsert: false});
   if (uploadError) {
    setAssetError(`Storage upload did not confirm its outcome. The operation is saved for safe recovery. ${uploadError.message}`);
    return;
   }
   if (!uploaded?.path) {
    setAssetError('The upload response did not confirm the stored path. The operation is saved for safe recovery.');
    return;
   }

   const metadata = {
    product_id: product.id,
    file_name: file.name,
    file_type: format.mime,
    storage_path: storagePath,
    file_size: file.size,
    asset_role: role,
   };
   saveOperation({
    product_id: product.id,
    operation_id: operationId,
    kind: 'orphan',
    phase: 'saving-metadata',
    storage_path: storagePath,
   });
   try {
    const {error: insertError} = await supabase.from('assets')
     .insert(metadata)
     .select(ASSET_FIELDS)
     .single();
    if (insertError) {
     await reconcileMetadataFailure(storagePath, metadata, insertError, isDefinitiveDatabaseError(insertError), operationId);
     return;
    }
   } catch (insertError) {
    await reconcileMetadataFailure(storagePath, metadata, insertError, isDefinitiveDatabaseError(insertError), operationId);
    return;
   }

   removeOperation(operationId);
   setAssetSuccess('Asset uploaded and linked to this draft.');
   const updatedAssets = await loadAssets();
   if (updatedAssets === null) {
    setAssetSuccess('Asset uploaded and metadata saved, but the list could not be refreshed. Reopen this draft to verify it.');
   }
  } catch (uploadError) {
   setAssetError(uploadError instanceof Error ? uploadError.message : 'Unable to upload this asset.');
  } finally {
   setUploadingRole('');
  }
 }

 async function executeReplacement(asset, file, operation) {
  if (!newAssetOperationsEnabled) {
   setAssetError('New asset replacement is disabled by the Asset Management feature gate.');
   return;
  }
  setAssetBusy(asset.id, true);
  setAssetError('');
  setAssetSuccess('');
  try {
   await assertAdministrator(session, allowed);
   await assertAssetManagementAvailable();
   saveOperation({...operation, phase: 'uploading'});
   const {data: uploadData, error: uploadError} = await supabase.storage
    .from(PRIVATE_BUCKET)
    .upload(operation.new_path, file, {contentType: operation.file_type, upsert: false});
   if (uploadError) {
    throw new Error(`Replacement upload outcome is uncertain; the operation was preserved for recovery. ${uploadError.message}`);
   }
   if (!uploadData?.path) {
    throw new Error('Replacement upload response did not confirm the object path. The operation was preserved.');
   }
   saveOperation({...operation, phase: 'associating'});
   await finishReplacement(operation);
  } catch (replaceError) {
   if (replaceError instanceof Error && replaceError.message.includes('Stale asset operation')) {
    saveOperation({...operation, phase: 'stale'});
   }
   setAssetError(replaceError instanceof Error ? replaceError.message : 'Replacement could not be confirmed. Retry from Pending asset operations.');
  } finally {
   setAssetBusy(asset.id, false);
  }
 }

 async function finishReplacement(operation) {
  await assertAdministrator(session, allowed);
  await assertAssetManagementAvailable();
  const {data, error: replaceError} = await supabase.rpc('replace_draft_asset', {
   p_asset_id: operation.asset_id,
   p_operation_id: operation.operation_id,
   p_expected_old_path: operation.expected_old_path,
   p_new_path: operation.new_path,
   p_file_name: operation.file_name,
   p_file_type: operation.file_type,
   p_file_size: operation.file_size,
  });
  if (replaceError) {
   throw new Error(`Replacement result is unconfirmed. Keep this operation ID and retry; do not upload another copy yet. ${replaceError.message}`);
  }
  const result = Array.isArray(data) ? data[0] : data;
  if (!result?.cleanup_path || result.cleanup_path !== operation.expected_old_path) {
   throw new Error('Replacement RPC returned an unexpected cleanup path. No Storage object was deleted.');
  }
  await runRegisteredCleanup(result.cleanup_path);
  removeOperation(operation.operation_id);
  setAssetSuccess('Asset replaced and the previous file was safely queued for cleanup.');
 }

 async function retryReplacementUpload(operation, event) {
  const file = event.currentTarget.files?.[0];
  event.currentTarget.value = '';
  if (!file || operation.phase === 'stale') return;
  const role = operation.new_path.split('/')[1];
  const validation = validateAssetFile(file, role, productType);
  if (validation.error
      || file.name !== operation.file_name
      || file.size !== operation.file_size
      || validation.format?.mime !== operation.file_type) {
   setAssetError('Choose a file matching the pending replacement name, size, extension, and MIME type. No file was uploaded.');
   return;
  }
  setAssetBusy(operation.asset_id, true);
  setAssetError('');
  try {
   await assertAdministrator(session, allowed);
   await assertAssetManagementAvailable();
   const {data, error: uploadError} = await supabase.storage
    .from(PRIVATE_BUCKET)
    .upload(operation.new_path, file, {contentType: operation.file_type, upsert: false});
   if (uploadError || !data?.path) {
    try {
     await finishReplacement(operation);
    } catch (reconcileError) {
     throw new Error(`Retry upload and replacement association remain unconfirmed. Keep this operation and retry safely. ${uploadError?.message || ''} ${reconcileError instanceof Error ? reconcileError.message : ''}`.trim());
    }
   } else {
    saveOperation({...operation, phase: 'associating'});
    await finishReplacement(operation);
   }
  } catch (retryError) {
   setAssetError(retryError instanceof Error ? retryError.message : 'Replacement upload retry could not be confirmed.');
  } finally {
   setAssetBusy(operation.asset_id, false);
  }
 }

 async function executeDeletion(asset, operation) {
  if (!newAssetOperationsEnabled) {
   setAssetError('New asset deletion is disabled by the Asset Management feature gate.');
   return;
  }
  setAssetBusy(asset.id, true);
  setAssetError('');
  setAssetSuccess('');
  try {
   await assertAdministrator(session, allowed);
   saveOperation({...operation, phase: 'registering'});
   await finishDeletion(operation);
  } catch (deleteError) {
   if (deleteError instanceof Error && deleteError.message.includes('Stale asset operation')) {
    saveOperation({...operation, phase: 'stale'});
   }
   setAssetError(deleteError instanceof Error ? deleteError.message : 'Delete could not be confirmed. Retry from Pending asset operations.');
  } finally {
   setAssetBusy(asset.id, false);
  }
 }

 async function finishDeletion(operation) {
  await assertAdministrator(session, allowed);
  await assertAssetManagementAvailable();
  const {data, error: deleteError} = await supabase.rpc('begin_delete_draft_asset', {
   p_asset_id: operation.asset_id,
   p_operation_id: operation.operation_id,
   p_expected_old_path: operation.expected_old_path,
  });
  if (deleteError) {
   throw new Error(`Delete result is unconfirmed. Retry using the same operation ID. ${deleteError.message}`);
  }
  const result = Array.isArray(data) ? data[0] : data;
  if (result?.cleanup_path !== operation.expected_old_path) {
   throw new Error('Delete RPC returned an unexpected cleanup path. No Storage object was deleted.');
  }
  await runRegisteredCleanup(result.cleanup_path);
  removeOperation(operation.operation_id);
  setAssetSuccess('Asset metadata was deleted and its Storage object was safely cleaned up.');
 }

 async function queueReplacementOrphan(operation) {
  if (!globalThis.crypto?.randomUUID) {
   setAssetError('This browser does not support secure UUID generation. The replacement object was preserved.');
   return;
  }
  const busyKey = operation.asset_id || operation.operation_id;
  setAssetBusy(busyKey, true);
  try {
   await registerAndCleanOrphan(operation.new_path, globalThis.crypto.randomUUID());
   removeOperation(operation.operation_id);
   setAssetSuccess('Unassociated replacement upload was registered and cleaned up.');
  } catch (cleanupError) {
   setAssetError(cleanupError instanceof Error ? cleanupError.message : 'The replacement upload was preserved; cleanup could not be confirmed.');
  } finally {
   setAssetBusy(busyKey, false);
  }
 }

 async function queueOrphanCleanup(operation) {
  const busyKey = operation.asset_id || operation.operation_id;
  setAssetBusy(busyKey, true);
  try {
   await registerAndCleanOrphan(operation.storage_path, operation.operation_id);
   setAssetSuccess('Unlinked upload was registered and cleaned up.');
  } catch (cleanupError) {
   setAssetError(cleanupError instanceof Error ? cleanupError.message : 'The uploaded file was preserved; cleanup could not be confirmed.');
  } finally {
   setAssetBusy(busyKey, false);
  }
 }

 async function recoverOperation(operation) {
  if (operation.kind === 'replace') {
   setAssetBusy(operation.asset_id, true);
   setAssetError('');
   try {
    await finishReplacement(operation);
   } catch (recoverError) {
    setAssetError(recoverError instanceof Error ? recoverError.message : 'Replacement recovery could not be confirmed.');
   } finally {
    setAssetBusy(operation.asset_id, false);
   }
   return;
  }
  if (operation.kind === 'delete') {
   setAssetBusy(operation.asset_id, true);
   setAssetError('');
   try {
    if (operation.phase === 'stale') {
     const {data: currentAsset, error: currentAssetError} = await supabase.from('assets')
      .select('storage_path')
      .eq('id', operation.asset_id)
      .maybeSingle();
     if (currentAssetError) throw new Error(`Could not reconcile the stale delete. No file was removed. ${currentAssetError.message}`);
     if (currentAsset && currentAsset.storage_path !== operation.expected_old_path) {
      removeOperation(operation.operation_id);
      setAssetError('The asset path changed since this delete was requested. The stale delete was discarded without removing a file.');
      await loadAssets();
      return;
     }
    }
    await finishDeletion(operation);
   } catch (recoverError) {
    setAssetError(recoverError instanceof Error ? recoverError.message : 'Delete recovery could not be confirmed.');
   } finally {
    setAssetBusy(operation.asset_id, false);
   }
   return;
  }
  if (operation.phase === 'metadata-uncertain' || operation.phase === 'saving-metadata') {
   const {data: linkedAsset, error: lookupError} = await supabase.from('assets')
    .select('id')
    .eq('storage_path', operation.storage_path)
    .maybeSingle();
   if (lookupError) {
    setAssetError(`Could not reconcile the metadata result. The object was preserved. ${lookupError.message}`);
    return;
   }
   if (linkedAsset) {
    removeOperation(operation.operation_id);
    await loadAssets();
    setAssetSuccess('The uncertain metadata operation was confirmed as associated; no cleanup was performed.');
    return;
   }
  }
  setConfirmation({kind: 'orphan', operation, reason: 'recovery'});
 }

 async function recoverQueuedCleanup(storagePath) {
  const busyKey = `cleanup:${storagePath}`;
  setAssetBusy(busyKey, true);
  try {
   await runRegisteredCleanup(storagePath);
   setPendingCleanup(current => current.filter(item => item.cleanup_path !== storagePath));
   setAssetSuccess('Pending cleanup completed.');
  } catch (cleanupError) {
   setAssetError(cleanupError instanceof Error ? cleanupError.message : 'Pending cleanup remains queued.');
  } finally {
   setAssetBusy(busyKey, false);
  }
 }

 function requestReplace(asset, event) {
  const file = event.currentTarget.files?.[0];
  event.currentTarget.value = '';
  if (!file) return;
  if (!newAssetOperationsEnabled) {
   setAssetError('New asset replacement is disabled by the Asset Management feature gate.');
   return;
  }
  const validation = validateAssetFile(file, asset.asset_role, productType);
  if (validation.error) {
   setAssetError(validation.error);
   return;
  }
  if (!globalThis.crypto?.randomUUID) {
   setAssetError('This browser does not support secure UUID generation. Use a current browser over HTTPS or localhost.');
   return;
  }
  const format = validation.format;
  const operation = {
   product_id: product.id,
   operation_id: globalThis.crypto.randomUUID(),
   kind: 'replace',
   phase: 'confirmation',
   asset_id: asset.id,
   expected_old_path: asset.storage_path,
   new_path: `${product.id}/${asset.asset_role}/${globalThis.crypto.randomUUID()}.${format.extension}`,
   file_name: file.name,
   file_type: format.mime,
   file_size: file.size,
  };
  setConfirmation({kind: 'replace', asset, file, operation});
 }

 function requestDelete(asset) {
  if (!newAssetOperationsEnabled) {
   setAssetError('New asset deletion is disabled by the Asset Management feature gate.');
   return;
  }
  if (!globalThis.crypto?.randomUUID) {
   setAssetError('This browser does not support secure UUID generation. Use a current browser over HTTPS or localhost.');
   return;
  }
  setConfirmation({
   kind: 'delete',
   asset,
   operation: {
    product_id: product.id,
    operation_id: globalThis.crypto.randomUUID(),
    kind: 'delete',
    phase: 'confirmation',
    asset_id: asset.id,
    expected_old_path: asset.storage_path,
   },
  });
 }

 function confirmAction() {
  const action = confirmation;
  setConfirmation(null);
  if (!action) return;
  if (action.kind === 'replace') {
   executeReplacement(action.asset, action.file, action.operation);
  } else if (action.kind === 'delete') {
   executeDeletion(action.asset, action.operation);
  } else if (action.kind === 'cleanup') {
   recoverQueuedCleanup(action.path);
  } else if (action.kind === 'orphan') {
   if (action.operation.kind === 'replace') {
    queueReplacementOrphan(action.operation);
   } else {
    queueOrphanCleanup(action.operation);
   }
  }
 }

 const roleSections = [
  {role: 'cover', title: 'Cover image', formats: ROLE_FORMATS.cover.map(key => FILE_FORMATS[key])},
  {role: 'preview', title: 'Product preview', formats: ROLE_FORMATS.preview.map(key => FILE_FORMATS[key])},
  {role: 'product', title: 'Product file', formats: allowedFormats('product', productType)},
 ];
 const anyAssetBusy = Boolean(uploadingRole) || Object.values(busyAssets).some(Boolean);

 return (
  <section className="gw-assets" aria-labelledby="gw-assets-heading">
   <h3 id="gw-assets-heading">Product Assets</h3>
   <p className="gw-assets-note">Files remain private in the private-products bucket. Maximum size: 50,000,000 bytes per file.</p>
   {productTypeChanged && <p className="gw-assets-note">Save the product type change before uploading assets, then reopen this draft.</p>}
   {roleSections.map(section => {
    const accept = [...new Set(section.formats.flatMap(format => [format.mime, ...format.extensions.map(extension => `.${extension}`)]))].join(',');
    return (
     <div className="gw-asset-upload" key={section.role}>
      <label>
       <strong>{section.title}</strong>
       <input
        type="file"
        accept={accept}
        disabled={anyAssetBusy || loading || productTypeChanged}
        onChange={event => uploadAsset(section.role, event)}
       />
      </label>
      <small>Allowed: {section.formats.map(format => format.extension.toUpperCase()).join(', ') || 'No supported format for this product type'}</small>
     </div>
    );
   })}
   {assetError && <p role="alert" className="gw-error">{assetError}</p>}
   {assetSuccess && <p role="status" className="gw-success">{assetSuccess}</p>}
   {!newAssetOperationsEnabled && (
    <p role="status" className="gw-assets-note">
     New Replace/Delete actions are disabled by the Asset Management feature gate.
     Existing registered cleanup and saved-operation recovery remain available.
    </p>
   )}
   {uploadingRole && <p role="status">Uploading {uploadingRole} asset… Keep this page open.</p>}
   <div className="gw-asset-list">
    <h4>Associated files</h4>
    {loading ? <p role="status">Loading assets…</p> : loadFailed ? <p>Associated files could not be loaded.</p> : !assets.length ? <p>No files are associated with this draft.</p> : (
     <ul>
      {assets.map(asset => (
       <li key={asset.id}>
        <div>
         <strong>{asset.file_name}</strong>
         <span>{asset.file_type} · {formatFileSize(asset.file_size)} · {asset.asset_role}</span>
        </div>
        <div className="gw-asset-actions">
         {signedUrls[asset.id] ? (
          <a href={signedUrls[asset.id].url} target="_blank" rel="noreferrer">Open temporary preview</a>
         ) : (
          <button type="button" className="gw-secondary gw-compact-button" disabled={anyAssetBusy} onClick={() => previewAsset(asset)}>Create 60-second preview</button>
         )}
         <label className="gw-asset-replace">
          <span className="gw-secondary gw-compact-button">{busyAssets[asset.id] ? 'Working…' : 'Replace'}</span>
          <input
           type="file"
           aria-label={`Choose replacement for ${asset.file_name}`}
           disabled={!newAssetOperationsEnabled || !managementAvailable || anyAssetBusy || loading || productTypeChanged}
           accept={[...new Set(allowedFormats(asset.asset_role, productType).flatMap(format => [format.mime, ...format.extensions.map(extension => `.${extension}`)]))].join(',')}
           onChange={event => requestReplace(asset, event)}
          />
         </label>
         <button type="button" className="gw-danger gw-compact-button" disabled={!newAssetOperationsEnabled || !managementAvailable || anyAssetBusy || loading} onClick={() => requestDelete(asset)}>
          {busyAssets[asset.id] ? 'Working…' : 'Delete'}
         </button>
        </div>
       </li>
      ))}
     </ul>
    )}
   </div>
   {(pendingCleanup.length > 0 || operations.length > 0) && (
    <div className="gw-pending-operations">
     <h4>Pending asset operations</h4>
     <p>These operations were preserved for safe recovery. Retrying reuses the original operation ID.</p>
     {operations.map(operation => (
      <div className="gw-pending-operation" key={operation.operation_id}>
       <span>{formatPendingAssetOperation(operation)}</span>
       <div className="gw-asset-actions">
        <button type="button" className="gw-secondary gw-compact-button" disabled={!managementAvailable || anyAssetBusy} onClick={() => recoverOperation(operation)}>
         {operation.kind === 'orphan' ? 'Review cleanup' : 'Resume safely'}
        </button>
        {operation.kind === 'replace' && operation.phase !== 'stale' && (
         <label className="gw-asset-replace">
          <span className="gw-secondary gw-compact-button">Retry replacement upload</span>
          <input
           type="file"
           aria-label={`Reselect ${pendingAssetFileName(operation) || 'replacement file'} to retry replacement`}
           disabled={!managementAvailable || anyAssetBusy}
           onChange={event => retryReplacementUpload(operation, event)}
          />
         </label>
        )}
        {operation.kind === 'replace' && (
         <button type="button" className="gw-danger gw-compact-button" disabled={!managementAvailable || anyAssetBusy} onClick={() => setConfirmation({kind: 'orphan', operation})}>
          Queue unlinked replacement for cleanup
         </button>
        )}
       </div>
      </div>
     ))}
     {pendingCleanup.map(item => (
      <div className="gw-pending-operation" key={item.operation_id}>
       <span>{formatPendingCleanup(item)}</span>
       <button type="button" className="gw-danger gw-compact-button" disabled={!managementAvailable || anyAssetBusy} onClick={() => setConfirmation({kind: 'cleanup', path: item.cleanup_path})}>
        Resume registered cleanup
       </button>
      </div>
     ))}
    </div>
   )}
   {confirmation && (
    <div className="gw-confirmation-backdrop">
     <section className="gw-confirmation" role="alertdialog" aria-modal="true" aria-labelledby="gw-confirmation-title">
      <h4 id="gw-confirmation-title">
       {confirmation.kind === 'replace' ? 'Replace this asset?' :
        confirmation.kind === 'delete' ? 'Delete this asset?' :
         confirmation.kind === 'cleanup' ? 'Resume registered cleanup?' : 'Register this unlinked upload for cleanup?'}
      </h4>
      <p>
       {confirmation.kind === 'replace'
        ? `A new private file will be uploaded for "${confirmation.asset.file_name}". The existing file is retained until its replacement metadata is confirmed.`
        : confirmation.kind === 'delete'
         ? `The metadata and private file for "${confirmation.asset.file_name}" will be removed.`
         : confirmation.kind === 'cleanup'
          ? 'Only this already-registered tombstoned path will be removed.'
          : 'The path will first be checked for an asset reference and registered as an orphan before any removal.'}
      </p>
      <div className="gw-form-actions">
       <button type="button" onClick={confirmAction}>Confirm</button>
       <button type="button" className="gw-secondary" onClick={() => setConfirmation(null)}>Cancel</button>
      </div>
     </section>
    </div>
   )}
   <p className="gw-assets-note">Replace and delete are limited to administrator-managed draft assets. Product deletion is not available.</p>
  </section>
 );
}

function productAssetMatchesType(asset, productType) {
 return assetMatchesFormats(asset, allowedFormats('product', productType));
}

function assetMatchesFormats(asset, formats) {
 const extension = asset.storage_path.split('.').pop()?.toLowerCase();
 return formats
  .some(format => format.mime === asset.file_type && format.extensions.includes(extension));
}

function ProductReadiness({product, assets}) {
 const price = Number(product.price);
 const priceMatchesAccess = Number.isFinite(price)
  && (product.access_type === 'free' ? price === 0 : product.access_type === 'premium' && price > 0);
 const requiredChecks = [
  {label: 'Product title', complete: Boolean(product.title?.trim())},
  {label: 'Product slug', complete: Boolean(product.slug?.trim())},
  {label: 'Product type', complete: PRODUCT_TYPES.includes(product.product_type)},
  {label: 'Access type', complete: ACCESS_TYPES.includes(product.access_type)},
  {label: 'Price matches access type', complete: priceMatchesAccess},
  {label: 'Currency', complete: Boolean(product.currency?.trim())},
  {label: 'Cover image', complete: assets.some(asset => asset.asset_role === 'cover' && assetMatchesFormats(asset, allowedFormats('cover')))},
  {label: 'Product preview', complete: assets.some(asset => asset.asset_role === 'preview' && assetMatchesFormats(asset, allowedFormats('preview')))},
  {label: 'Compatible product file', complete: assets.some(asset => asset.asset_role === 'product' && productAssetMatchesType(asset, product.product_type))},
 ];
 const recommendations = [
  {label: 'SEO title', complete: Boolean(product.seo_title?.trim())},
  {label: 'SEO description', complete: Boolean(product.seo_description?.trim())},
  {label: 'Keywords', complete: Array.isArray(product.keywords) && product.keywords.some(keyword => keyword.trim())},
 ];

 return (
  <section className="gw-readiness" aria-labelledby="gw-readiness-heading">
   <h3 id="gw-readiness-heading">Product Readiness</h3>
   <p>Informational checklist only; this does not approve or publish the draft.</p>
   <h4>Required fields and assets</h4>
   <ul>
    {requiredChecks.map(check => (
     <li className={check.complete ? 'is-ready' : 'is-missing'} key={check.label}>
      <strong>{check.label}</strong><span>{check.complete ? 'Complete' : 'Missing or invalid'}</span>
     </li>
    ))}
   </ul>
   <h4>SEO recommendations</h4>
   <ul>
    {recommendations.map(check => (
     <li className={check.complete ? 'is-ready' : 'is-recommended'} key={check.label}>
      <strong>{check.label}</strong><span>{check.complete ? 'Provided' : 'Recommended'}</span>
     </li>
    ))}
   </ul>
  </section>
 );
}

function MarketingPreparation({product}) {
 const draft = prepareMarketing(product);
 const [feedback, setFeedback] = useState('');
 async function copy(value, label) {
  try {
   await navigator.clipboard.writeText(value);
   setFeedback(label + ' copied.');
  } catch {
   setFeedback('Clipboard unavailable. Select and copy the text manually.');
  }
 }
 const fields = [
  {label: 'Pinterest title', value: draft.pinterest.title},
  {label: 'Pinterest description', value: draft.pinterest.description},
  {label: 'Gumroad title', value: draft.gumroad.title},
  {label: 'Gumroad description', value: draft.gumroad.description},
  {label: 'Gumroad price', value: [draft.gumroad.price, draft.gumroad.currency].filter(Boolean).join(' ')},
  {label: 'Gumroad tags', value: draft.gumroad.keywords},
 ];
 return (
  <section className="gw-readiness" aria-label="Marketing preparation">
   <h3>Marketing preparation</h3>
   <p>Copy saved product information for Pinterest and Gumroad. Nothing is sent or published. Add the final public destination link only when it is available and approved.</p>
   {fields.map(({label, value}) => (
    <div key={label} style={{marginBottom: '12px'}}>
     <label style={{display: 'block'}}>{label}
      <textarea readOnly value={value} rows={label.endsWith('description') ? 3 : 1} style={{display: 'block', width: '100%'}} />
     </label>
     <button type="button" className="gw-secondary gw-compact-button" disabled={!value} onClick={() => copy(value, label)}>Copy</button>
    </div>
   ))}
   <p role="status">{feedback}</p>
  </section>
 );
}

function ProductPreview({fallbackProduct, session, allowed, onEdit, onReviewed}) {
 const [product, setProduct] = useState(null);
 const [assets, setAssets] = useState([]);
 const [selectedAssetIds, setSelectedAssetIds] = useState({cover: '', preview: ''});
 const [signedUrls, setSignedUrls] = useState({});
 const [loading, setLoading] = useState(true);
 const [linkingRole, setLinkingRole] = useState('');
 const [reviewing, setReviewing] = useState(false);
 const [error, setError] = useState('');

 useEffect(() => {
  let active = true;
  async function loadPreview() {
   setLoading(true);
   setError('');
   try {
    await assertAdministrator(session, allowed);
    const [productResult, assetsResult] = await Promise.all([
     supabase.from('products')
      .select(PRODUCT_FIELDS)
      .eq('id', fallbackProduct.id)
      .eq('status', 'draft')
      .maybeSingle(),
     supabase.from('assets')
      .select(ASSET_FIELDS)
      .eq('product_id', fallbackProduct.id)
      .order('created_at', {ascending: false}),
    ]);
    if (productResult.error) throw productResult.error;
    if (assetsResult.error) throw assetsResult.error;
    if (!productResult.data) throw new Error('This product is no longer a draft or is unavailable.');
    if (!active) return;

    const nextAssets = assetsResult.data ?? [];
    setProduct(productResult.data);
    setAssets(nextAssets);
    setSelectedAssetIds({
     cover: nextAssets.filter(asset => asset.asset_role === 'cover').length === 1
      ? nextAssets.find(asset => asset.asset_role === 'cover').id : '',
     preview: nextAssets.filter(asset => asset.asset_role === 'preview').length === 1
      ? nextAssets.find(asset => asset.asset_role === 'preview').id : '',
    });
   } catch (loadError) {
    if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load this product preview.');
   } finally {
    if (active) setLoading(false);
   }
  }
  loadPreview();
  return () => {
   active = false;
  };
 }, [allowed, fallbackProduct.id, session]);

 useEffect(() => {
  const timers = Object.entries(signedUrls).map(([role, link]) => window.setTimeout(() => {
   setSignedUrls(current => {
    if (current[role]?.url !== link.url) return current;
    const next = {...current};
    delete next[role];
    return next;
   });
  }, Math.max(0, link.expiresAt - Date.now())));
  return () => timers.forEach(window.clearTimeout);
 }, [signedUrls]);

 function chooseAsset(role, assetId) {
  setSelectedAssetIds(current => ({...current, [role]: assetId}));
  setSignedUrls(current => {
   const next = {...current};
   delete next[role];
   return next;
  });
  setError('');
 }

 async function generatePreviewUrl(role) {
  const asset = assets.find(item => item.id === selectedAssetIds[role]);
  if (!asset) {
   setError(`Select a ${role} asset first.`);
   return;
  }
  setLinkingRole(role);
  setError('');
  try {
   await assertAdministrator(session, allowed);
   const expiresAt = Date.now() + 60000;
   const {data, error: signedUrlError} = await supabase.storage
    .from(PRIVATE_BUCKET)
    .createSignedUrl(asset.storage_path, 60);
   if (signedUrlError) throw signedUrlError;
   setSignedUrls(current => ({...current, [role]: {assetId: asset.id, url: data.signedUrl, expiresAt}}));
  } catch (previewError) {
   setError(previewError instanceof Error ? previewError.message : 'Unable to create a temporary preview URL.');
  } finally {
   setLinkingRole('');
  }
 }

 function renderMedia(role) {
  const link = signedUrls[role];
  if (!link || link.assetId !== selectedAssetIds[role]) {
   return <p className="gw-preview-placeholder">Generate a temporary URL to view this private {role}.</p>;
  }
  const asset = assets.find(item => item.id === selectedAssetIds[role]);
  if (asset?.file_type === 'video/mp4') {
   return <video className="gw-preview-media" src={link.url} controls />;
  }
  if (asset?.file_type?.startsWith('image/')) {
   return <img className="gw-preview-media" src={link.url} alt={`${product.title} ${role}`} />;
  }
  return <p className="gw-preview-placeholder">This asset type cannot be displayed inline.</p>;
 }

 async function publishDraft() {
  if (reviewing || !product || storedAssetOperations(product.id).length) {
   setError('Resolve pending asset operations before reviewing.');
   return;
  }
  if (!window.confirm('Approve and publish this exact free greeting on the public Golden Wishes website? All three associated files will be downloadable.')) return;
  setReviewing(true);
  setError('');
  try {
   await assertAdministrator(session, allowed);
   const {data, error: reviewError} = await supabase.rpc('gw_publish_free', {
    p_product_id: product.id, p_expected_updated_at: product.updated_at,
    p_expected_assets: assets.map(({id, storage_path, file_name, file_type, file_size, asset_role}) =>
     ({id, storage_path, file_name, file_type, file_size, asset_role})).sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
   });
   if (reviewError) throw reviewError;
   if (data?.status !== 'published') throw new Error('Publication result is uncertain; reload the product list before trying again.');
   onReviewed('published');
  } catch (err) {
   setError(err?.message || 'Review failed or was interrupted. Reload the product list before retrying.');
  } finally { setReviewing(false); }
 }

 const coverAssets = assets.filter(asset => asset.asset_role === 'cover');
 const previewAssets = assets.filter(asset => asset.asset_role === 'preview');
 const productFiles = assets.filter(asset => asset.asset_role === 'product');
 const compatibleProductFiles = productFiles.filter(asset => productAssetMatchesType(asset, product?.product_type));

 return (
  <section className="gw-product-preview" aria-labelledby="gw-preview-heading">
   <div className="gw-preview-heading">
    <div><h2 id="gw-preview-heading">Preview Product</h2><p>Private draft preview · no publishing or transactions</p></div>
    <button type="button" className="gw-secondary" onClick={() => onEdit(product ?? fallbackProduct)}>Back to Edit Draft</button>
   </div>
   {loading ? <p role="status">Loading saved product data…</p> : error && !product ? <p role="alert" className="gw-error">{error}</p> : product && (
    <>
     {error && <p role="alert" className="gw-error">{error}</p>}
     <div className="gw-preview-card">
      <span className="gw-preview-draft-label">Draft preview</span>
      <h3>{product.title || 'Untitled product'}</h3>
      <p className="gw-preview-description">{product.description || 'No description provided.'}</p>
      <dl className="gw-preview-details">
       <div><dt>Category</dt><dd>{product.category || 'Not set'}</dd></div>
       <div><dt>Product type</dt><dd>{product.product_type || 'Not set'}</dd></div>
       <div><dt>Access type</dt><dd>{product.access_type || 'Not set'}</dd></div>
       <div><dt>Price</dt><dd>{product.price} {product.currency}</dd></div>
      </dl>

      <div className="gw-preview-media-grid">
       {[
        {role: 'cover', title: 'Cover image', entries: coverAssets},
        {role: 'preview', title: 'Product preview', entries: previewAssets},
       ].map(section => {
        const selected = section.entries.find(asset => asset.id === selectedAssetIds[section.role]);
        return (
         <section className="gw-preview-media-panel" key={section.role}>
          <h4>{section.title}</h4>
          {!section.entries.length ? <p className="gw-preview-placeholder">No {section.role} asset is associated with this draft.</p> : (
           <>
            {section.entries.length > 1 && <p className="gw-assets-note">Multiple {section.role} assets exist. Choose one; none was selected automatically.</p>}
            <label>
             Select {section.role}
             <select value={selectedAssetIds[section.role]} onChange={event => chooseAsset(section.role, event.target.value)}>
              <option value="">{section.entries.length > 1 ? 'Choose an asset' : 'Select asset'}</option>
              {section.entries.map(asset => (
               <option key={asset.id} value={asset.id}>{asset.file_name} · {asset.file_type}</option>
              ))}
             </select>
            </label>
            <button type="button" className="gw-secondary gw-compact-button" disabled={!selected || linkingRole === section.role} onClick={() => generatePreviewUrl(section.role)}>
             {linkingRole === section.role ? 'Generating link…' : signedUrls[section.role]?.assetId === selected?.id ? 'Regenerate 60-second preview' : 'Generate 60-second preview'}
            </button>
            {renderMedia(section.role)}
           </>
          )}
         </section>
        );
       })}
      </div>

      <section className="gw-preview-download">
       <h4>Downloadable product file</h4>
       {!productFiles.length ? <p>No product file is associated with this draft.</p> : (
        <ul>
         {productFiles.map(asset => (
          <li key={asset.id}>
           <strong>{asset.file_name}</strong>
           <span>{asset.file_type} · {formatFileSize(asset.file_size)}{productAssetMatchesType(asset, product.product_type) ? ' · Compatible' : ' · Not compatible with this product type'}</span>
          </li>
         ))}
        </ul>
       )}
       <button type="button" disabled>{product.access_type === 'premium' ? 'Buy (demonstration only)' : 'Download (demonstration only)'}</button>
       <p>Demonstration only. No original-file URL, download, purchase, or transaction is available in this preview.</p>
      </section>
     </div>
     <ProductReadiness product={product} assets={assets} />
     <MarketingPreparation key={product.id} product={product} />
     {import.meta.env.VITE_PRODUCT_REVIEW_MODE === 'enabled' && product.status === 'draft' && (
      <section className="gw-readiness">
       <h3>Publish greeting</h3>
       <p>Free GIF and MP4 greetings only. Confirming publishes this exact draft and its three associated files on Golden Wishes. Premium products remain private.</p>
       <div className="gw-row-actions">
        <button type="button" disabled={reviewing || product.access_type !== 'free' || Number(product.price) !== 0 || !['GIF','MP4'].includes(product.product_type) || assets.length !== 3 || !['cover','preview','product'].every(role => assets.some(a => a.asset_role === role))} onClick={publishDraft}>{reviewing ? 'Publishing…' : 'Approve & Publish'}</button>
       </div>
      </section>
     )}
     <button type="button" className="gw-secondary" onClick={() => onEdit(product)}>Back to Edit Draft</button>
    </>
   )}
  </section>
 );
}

function slugify(value) {
 return value
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .trim()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '');
}

function formValues(product) {
 return {
  title: product?.title ?? '',
  description: product?.description ?? '',
  category: product?.category ?? '',
  audience: product?.audience ?? 'Everyone',
  product_type: product?.product_type ?? '',
  access_type: product?.access_type ?? 'free',
  price: String(product?.price ?? 0),
  currency: product?.currency ?? 'EUR',
  seo_title: product?.seo_title ?? '',
  seo_description: product?.seo_description ?? '',
  keywords: (product?.keywords ?? []).join(', '),
 };
}

function ProductForm({product, onSave, onCancel, saving, error, session, allowed}) {
 const [values, setValues] = useState(() => formValues(product));
 const [validationError, setValidationError] = useState('');
 const [assetState, setAssetState] = useState(product ? 'loading' : 'not-applicable');
 const [hasAssets, setHasAssets] = useState(false);
 const editing = Boolean(product);
 const slug = slugify(values.title);
 const reportAssetState = useCallback((state, foundAssets) => {
  setAssetState(state);
  setHasAssets(foundAssets);
 }, []);

 function change(field, value) {
  setValues(current => ({...current, [field]: value}));
  setValidationError('');
 }

 function submit(event) {
  event.preventDefault();
  const title = values.title.trim();
  const nextSlug = slugify(title);
  const price = Number(values.price);
  if (!title) {
   setValidationError('Product title is required.');
   return;
  }
  if (!nextSlug) {
   setValidationError('Enter a title containing letters or numbers to generate a slug.');
   return;
  }
  if (!PRODUCT_TYPES.includes(values.product_type)) {
   setValidationError('Select a product type.');
   return;
  }
  if (!ACCESS_TYPES.includes(values.access_type)) {
   setValidationError('Select an access type.');
   return;
  }
  if (editing && values.product_type !== product.product_type && (assetState !== 'ready' || hasAssets)) {
   setValidationError('Product type cannot be changed while associated assets exist or their status cannot be verified.');
   return;
  }
  if (values.price.trim() === '' || !Number.isFinite(price) || price < 0) {
   setValidationError('Price must be a number greater than or equal to zero.');
   return;
  }
  if (!values.currency.trim()) {
   setValidationError('Currency is required.');
   return;
  }

  onSave({
   title,
   slug: nextSlug,
   description: values.description.trim() || null,
   category: values.category.trim() || null,
   audience: values.audience.trim() || 'Everyone',
   product_type: values.product_type,
   access_type: values.access_type,
   price,
   currency: values.currency.trim(),
   seo_title: values.seo_title.trim() || null,
   seo_description: values.seo_description.trim() || null,
   keywords: values.keywords.split(/[,\n]+/).map(keyword => keyword.trim()).filter(Boolean),
   status: 'draft',
  });
 }

 return (
  <form className="gw-product-form" onSubmit={submit} noValidate>
   <h3>{editing ? 'Edit Draft' : 'Create Draft'}</h3>
   <div className="gw-form-grid">
    <label className="gw-field-full">
     Product title *
     <input autoFocus required value={values.title} onChange={event => change('title', event.target.value)} />
    </label>
    <div className="gw-field-full gw-slug-preview">
     Slug: <code>{slug || 'Generated from product title'}</code>
    </div>
    <label className="gw-field-full">
     Description
     <textarea value={values.description} onChange={event => change('description', event.target.value)} rows="4" />
    </label>
    <label>
     Category
     <input value={values.category} onChange={event => change('category', event.target.value)} />
    </label>
    <label>
     Audience
     <input value={values.audience} onChange={event => change('audience', event.target.value)} />
    </label>
    <label>
     Product type *
     <select
      required
      value={values.product_type}
      disabled={editing && (assetState !== 'ready' || hasAssets)}
      onChange={event => change('product_type', event.target.value)}
     >
      <option value="">Select a product type</option>
      {PRODUCT_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
     </select>
     {editing && assetState === 'loading' && <small>Checking associated files before enabling product type changes.</small>}
     {editing && assetState === 'error' && <small>Product type is locked because associated files could not be verified.</small>}
     {editing && assetState === 'ready' && hasAssets && <small>Product type is locked because this draft has associated files.</small>}
    </label>
    <label>
     Access type *
     <select required value={values.access_type} onChange={event => change('access_type', event.target.value)}>
      {ACCESS_TYPES.map(type => <option key={type} value={type}>{type === 'free' ? 'Free' : 'Premium'}</option>)}
     </select>
    </label>
    <label>
     Price *
     <input type="number" min="0" step="0.01" required value={values.price} onChange={event => change('price', event.target.value)} />
    </label>
    <label>
     Currency *
     <input required value={values.currency} onChange={event => change('currency', event.target.value)} />
    </label>
    <label>
     SEO title
     <input value={values.seo_title} onChange={event => change('seo_title', event.target.value)} />
    </label>
    <label>
     SEO description
     <textarea value={values.seo_description} onChange={event => change('seo_description', event.target.value)} rows="3" />
    </label>
    <label className="gw-field-full">
     Keywords
     <textarea value={values.keywords} onChange={event => change('keywords', event.target.value)} rows="3" placeholder="Separate keywords with commas or new lines" />
    </label>
   </div>
   {editing && (
    <ProductAssets
     product={product}
     productType={values.product_type}
     productTypeChanged={editing && values.product_type !== product.product_type}
     session={session}
     allowed={allowed}
     onAssetStateChange={reportAssetState}
    />
   )}
   <p className="gw-draft-note">Status: <strong>Draft</strong>. Products are saved as drafts only.</p>
   {(validationError || error) && <p role="alert" className="gw-error">{validationError || error}</p>}
   <div className="gw-form-actions">
    <button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save as draft'}</button>
    <button type="button" className="gw-secondary" disabled={saving} onClick={onCancel}>Cancel</button>
   </div>
  </form>
 );
}

export default function Dashboard() {
 const [session, setSession] = useState(undefined);
 const [allowed, setAllowed] = useState(false);
 const [checking, setChecking] = useState(true);
 const [email, setEmail] = useState('');
 const [password, setPassword] = useState('');
 const [error, setError] = useState('');
 const [success, setSuccess] = useState('');
 const [busy, setBusy] = useState(false);
 const [saving, setSaving] = useState(false);
 const [withdrawingId, setWithdrawingId] = useState(null);
 const [products, setProducts] = useState([]);
 const [loading, setLoading] = useState(false);
 const [refreshKey, setRefreshKey] = useState(0);
 const [editor, setEditor] = useState(null);
 const [showPinterest, setShowPinterest] = useState(false);
 const [showGumroad, setShowGumroad] = useState(false);

 useEffect(() => {
  let active = true;
  const {data: {subscription}} = supabase.auth.onAuthStateChange((_event, next) => {
   if (active) setSession(next);
  });
  supabase.auth.getSession().then(({data, error: sessionError}) => {
   if (!active) return;
   if (sessionError) setError(sessionError.message);
   setSession(data.session);
  });
  return () => {
   active = false;
   subscription.unsubscribe();
  };
 }, []);

 useEffect(() => {
  let active = true;
  setAllowed(false);
  setProducts([]);
  setChecking(true);
  if (!session) {
   setChecking(false);
   return undefined;
  }
  supabase.rpc('is_admin').then(({data, error: accessError}) => {
   if (!active) return;
   setAllowed(data === true && !accessError);
   setChecking(false);
   if (accessError) setError(accessError.message);
  });
  return () => {
   active = false;
  };
 }, [session]);

 useEffect(() => {
  if (!allowed || !session) return undefined;
  let active = true;
  setLoading(true);
  supabase.from('products')
   .select(PRODUCT_FIELDS)
   .order('created_at', {ascending: false})
   .limit(100)
   .then(({data, error: loadError}) => {
    if (!active) return;
    if (loadError) {
     setError(loadError.message);
     setProducts([]);
    } else {
     setProducts(data ?? []);
    }
    setLoading(false);
   }, loadError => {
    if (!active) return;
    setError(loadError instanceof Error ? loadError.message : 'Unable to load products.');
    setProducts([]);
    setLoading(false);
   });
  return () => {
   active = false;
  };
 }, [allowed, session, refreshKey]);

 async function login(event) {
  event.preventDefault();
  setBusy(true);
  setError('');
  try {
   const {error: loginError} = await supabase.auth.signInWithPassword({email, password});
   if (loginError) setError(loginError.message);
  } catch (loginError) {
   setError(loginError instanceof Error ? loginError.message : 'Unable to sign in.');
  } finally {
   setBusy(false);
   setPassword('');
  }
 }

 async function logout() {
  setError('');
  setSuccess('');
  const {error: logoutError} = await supabase.auth.signOut();
  if (logoutError) setError(logoutError.message);
 }

 async function saveProduct(values) {
  if (!allowed || !session || !editor) return;
  setSaving(true);
  setError('');
  setSuccess('');
  try {
   let result;
   if (editor.mode === 'edit') {
     if (values.product_type !== editor.product.product_type) {
      const {data: adminStatus, error: adminError} = await supabase.rpc('is_admin');
      if (adminError || adminStatus !== true) {
       setError(adminError?.message ?? 'Administrator permission could not be verified.');
       return;
      }
      const {data: linkedAsset, error: assetCheckError} = await supabase.from('assets')
       .select('id')
       .eq('product_id', editor.product.id)
       .limit(1)
       .maybeSingle();
      if (assetCheckError) {
       setError(`Product type was not changed because associated files could not be verified. ${assetCheckError.message}`);
       return;
      }
      if (linkedAsset) {
       setError('Product type cannot be changed because this draft has associated files.');
       return;
      }
     }
    result = await supabase.from('products')
     .update({...values, updated_at: new Date().toISOString()})
     .eq('id', editor.product.id)
     .eq('status', 'draft')
     .select(PRODUCT_FIELDS)
     .maybeSingle();
   } else {
    result = await supabase.from('products')
     .insert(values)
     .select(PRODUCT_FIELDS)
     .single();
   }
   if (result.error) {
    setError(result.error.message);
    return;
   }
   if (!result.data) {
    setError('This draft is no longer available to edit. Refresh the product list and try again.');
    return;
   }
   setEditor(null);
   setSuccess(editor.mode === 'edit' ? 'Draft updated successfully.' : 'Draft created successfully.');
   setRefreshKey(value => value + 1);
  } catch (saveError) {
   setError(saveError instanceof Error ? saveError.message : 'Unable to save this draft.');
  } finally {
   setSaving(false);
  }
 }

 async function withdrawGreeting(product) {
  if (withdrawingId || editor || !product || product.status !== 'published') return;
  if (!window.confirm('Withdraw this greeting from the public Golden Wishes catalog? The files and approval history will remain. Previously issued download links can remain usable until they expire. This does not retract any external posts.')) return;
  setWithdrawingId(product.id);
  setError('');
  setSuccess('');
  try {
   await assertAdministrator(session, allowed);
   const {data, error: withdrawError} = await supabase.rpc('gw_unpublish_free', {
    p_product_id: product.id, p_expected_updated_at: product.updated_at,
   });
   if (withdrawError) throw withdrawError;
   if (data?.status !== 'draft' || data?.product_id !== product.id) throw new Error('Withdrawal result is uncertain. Check the refreshed product list.');
   setSuccess('Greeting withdrawn from the website; the draft and its files are retained.');
  } catch (err) {
   setError(err?.message || 'Withdrawal was interrupted. Check the refreshed product list before retrying.');
  } finally {
   setWithdrawingId(null);
   setRefreshKey(n => n + 1);
  }
 }

 function openEditor(nextEditor) {
  setError('');
  setSuccess('');
  setEditor(nextEditor);
 }

 return (
  <main className="gw-admin">
   <header>
    <div><small>GOLDEN WISHES</small><h1>Studio</h1></div>
    <a href="#">Public website</a>
    {session && <button onClick={logout}>Sign out</button>}
   </header>
   {error && !editor && <p role="alert" className="gw-error">{error}</p>}
   {success && <p role="status" className="gw-success">{success}</p>}
   {session === undefined || checking ? <p role="status">Checking access…</p> :
    !session ? (
     <form className="gw-login-form" onSubmit={login}>
      <h2>Administrator sign in</h2>
      <label>Email<input type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} /></label>
      <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} /></label>
      <button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
     </form>
    ) : !allowed ? <p role="alert">Access denied. Administrator permission is required.</p> : (
     <>
      <div className="gw-dashboard-heading">
       <div><h2>Product overview</h2><p>Private workspace · Website publication requires explicit approval.</p></div>
       <div className="gw-row-actions">
        {import.meta.env.VITE_PINTEREST_PLANNING_MODE === 'enabled' && <button type="button" className="gw-secondary" aria-expanded={showPinterest} onClick={()=>setShowPinterest(v=>!v)}>{showPinterest?'Close Pinterest calendar':'Pinterest calendar'}</button>}
        {import.meta.env.VITE_GUMROAD_READ_MODE === 'enabled' && <button type="button" className="gw-secondary" aria-expanded={showGumroad} onClick={()=>setShowGumroad(v=>!v)}>{showGumroad?'Close Gumroad catalog':'Gumroad catalog'}</button>}
        <button onClick={() => openEditor({mode: 'create'})}>Create Draft</button>
       </div>
      </div>
      <div className="gw-stats">
       {[
        ['Loaded products', products.length],
        ['Drafts', products.filter(product => product.status === 'draft').length],
        ['Awaiting approval', products.filter(product => product.status === 'pending_approval').length],
        ['Published', products.filter(product => product.status === 'published').length],
       ].map(([label, count]) => <section key={label}><small>{label}</small><strong>{count}</strong></section>)}
      </div>
      {import.meta.env.VITE_PINTEREST_PLANNING_MODE === 'enabled' && showPinterest && <PinterestCalendar products={products} />}
      {import.meta.env.VITE_GUMROAD_READ_MODE === 'enabled' && showGumroad && <GumroadCatalog />}
      <p>Showing up to 100 newest products.</p>
      {editor?.mode === 'preview' && (
       <ProductPreview
        fallbackProduct={editor.product}
        session={session}
        allowed={allowed}
        onEdit={product => openEditor({mode: 'edit', product})}
        onReviewed={decision => { setEditor(null); setSuccess(decision === 'published' ? 'Greeting published on Golden Wishes.' : 'Review completed.'); setRefreshKey(n => n + 1); }}
       />
      )}
      {editor && editor.mode !== 'preview' && (
       <ProductForm
        key={editor.mode === 'edit' ? editor.product.id : 'create'}
        product={editor.mode === 'edit' ? editor.product : null}
        onSave={saveProduct}
        onCancel={() => { setEditor(null); setError(''); }}
        saving={saving}
        error={error}
        session={session}
        allowed={allowed}
       />
      )}
      {loading ? <p role="status">Loading products…</p> : !products.length ? <p>No products found in Supabase.</p> : (
       <div className="gw-table">
        <table>
         <thead><tr>{['Title', 'Category', 'Format', 'Access', 'Price', 'Status', 'Actions'].map(label => <th key={label}>{label}</th>)}</tr></thead>
         <tbody>
          {products.map(product => (
           <tr key={product.id}>
            <td>{product.title}</td>
            <td>{product.category}</td>
            <td>{product.product_type}</td>
            <td>{product.access_type}</td>
            <td>{product.price} {product.currency}</td>
            <td>{product.status}</td>
            <td>
             {import.meta.env.VITE_PRODUCT_UNPUBLISH_MODE === 'enabled' && product.status === 'published' && product.access_type === 'free' && ['GIF','MP4'].includes(product.product_type) && (
              <button type="button" className="gw-secondary gw-compact-button" disabled={Boolean(withdrawingId || editor || saving || loading)} onClick={() => withdrawGreeting(product)}>{withdrawingId === product.id ? 'Withdrawing…' : 'Unpublish'}</button>
             )}
             {product.status === 'draft' && (
              <div className="gw-row-actions">
               <button type="button" className="gw-compact-button" onClick={() => openEditor({mode: 'preview', product})}>Preview Product</button>
               <button type="button" className="gw-compact-button" onClick={() => openEditor({mode: 'edit', product})}>Edit Draft</button>
              </div>
             )}
            </td>
           </tr>
          ))}
         </tbody>
        </table>
       </div>
      )}
     </>
    )}
  </main>
 );
}
