import { registerTool } from '../../core/registry';
import {
  CHECKSUM_ALPHABET,
  computeSuffix,
  convertBulk,
  convertId,
  extractIdInput,
  formatBulkColumn,
  formatBulkCsv,
  formatBulkTsv,
  type BulkConversionResult,
  type BulkRowResult,
  type ExtractedIdInput,
  type IdConversionResult,
} from './convert';
import { mountIdTool, type IdMountOptions, type IdToolInstance, type IdToolMode } from './ui';

export const idTool = {
  mount: mountIdTool,
  convert: convertId,
  convertBulk,
};

registerTool<IdMountOptions, IdToolInstance, typeof idTool>('id', idTool);

export {
  CHECKSUM_ALPHABET,
  computeSuffix,
  convertBulk,
  convertId,
  extractIdInput,
  formatBulkColumn,
  formatBulkCsv,
  formatBulkTsv,
  mountIdTool,
  type BulkConversionResult,
  type BulkRowResult,
  type ExtractedIdInput,
  type IdConversionResult,
  type IdMountOptions,
  type IdToolInstance,
  type IdToolMode,
};
