import test from 'node:test';
import assert from 'node:assert/strict';
import {
 formatPendingAssetOperation,
 formatPendingCleanup,
 pendingAssetFileName,
} from './assetOperationLabels.js';

test('labels upload operations without exposing full Storage paths', () => {
 assert.equal(
  formatPendingAssetOperation({
   kind: 'orphan',
   phase: 'registering',
   storage_path: 'product-id/product/file.mp4',
  }),
  'Unlinked upload: file.mp4 · registering',
 );
 assert.equal(
  formatPendingAssetOperation({kind: 'orphan', phase: 'uploading'}),
  'Unlinked upload · uploading',
 );
});

test('labels replacements using their optional file name or new path', () => {
 assert.equal(
  formatPendingAssetOperation({
   kind: 'replace',
   phase: 'associating',
   new_path: 'product-id/product/replacement.mp4',
  }),
  'Replacement upload: replacement.mp4 · associating',
 );
 assert.equal(pendingAssetFileName({kind: 'replace'}), '');
 assert.equal(
  pendingAssetFileName({
   kind: 'replace',
   expected_old_path: 'product-id/product/original.mp4',
  }),
  '',
 );
});

test('labels deletions from the old path rather than an absent Storage path', () => {
 assert.equal(
  formatPendingAssetOperation({
   kind: 'delete',
   phase: 'registering',
   expected_old_path: 'product-id/product/original.mp4',
  }),
  'Delete asset: original.mp4 · registering',
 );
});

test('labels cleanup rows and safely fall back for absent or null values', () => {
 assert.equal(
  formatPendingCleanup({
   operation_kind: 'delete',
   cleanup_path: 'product-id/product/original.mp4',
   cleanup_state: 'pending',
  }),
  'Deletion cleanup: original.mp4 · pending',
 );
 assert.equal(
  formatPendingCleanup({
   operation_kind: 'undefined',
   cleanup_path: null,
   cleanup_state: undefined,
  }),
  'Asset cleanup · status unavailable',
 );
 assert.equal(
  formatPendingAssetOperation({
   kind: 'delete',
   phase: null,
   expected_old_path: 'product-id/product/undefined',
  }),
  'Delete asset · awaiting recovery',
 );
});
