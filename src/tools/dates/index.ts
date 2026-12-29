import { registerTool } from '../../core/registry';
import {
  DATE_LITERAL_SPECS,
  isValidSoqlFieldName,
  LITERAL_SPEC_MAP,
  parseDateLiteral,
  SOQL_DATE_OPERATORS,
  type DateLiteralCategory,
  type DateLiteralSpec,
  type DateLiteralUnit,
  type ParsedDateLiteral,
  type ParseLiteralOptions,
  type SoqlDateOperator,
} from './literals';
import { explainDateLiteral, type DateExplanationResult, type ExplainDateOptions, type SoqlFieldType } from './range';
import { mountDatesTool, type DatesMountOptions, type DatesToolInstance } from './ui';

export const datesTool = {
  mount: mountDatesTool,
  explain: explainDateLiteral,
};

registerTool<DatesMountOptions, DatesToolInstance, typeof datesTool>('dates', datesTool);

export {
  DATE_LITERAL_SPECS,
  explainDateLiteral,
  isValidSoqlFieldName,
  LITERAL_SPEC_MAP,
  mountDatesTool,
  parseDateLiteral,
  SOQL_DATE_OPERATORS,
  type DateExplanationResult,
  type DateLiteralCategory,
  type DateLiteralSpec,
  type DateLiteralUnit,
  type DatesMountOptions,
  type DatesToolInstance,
  type ExplainDateOptions,
  type ParsedDateLiteral,
  type ParseLiteralOptions,
  type SoqlDateOperator,
  type SoqlFieldType,
};
