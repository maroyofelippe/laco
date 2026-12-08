/**
 * Mensagens de validação em português.
 *
 * O class-validator gera mensagens em inglês ("email must be an email"), que chegavam assim ao app
 * e ao painel. Aqui elas são trocadas pela versão em português a partir do nome da regra violada.
 * Mensagens próprias, escritas nos DTOs com `{ message }`, são mantidas como estão.
 */

/** Mensagem padrão do class-validator (em inglês), e não uma escrita por nós. */
const DEFAULT_EN = /^(each value in )?\S+ (must|should|has to)\b|^property \S+ should not exist$|^an instance of /;

const num = (msg: string) => msg.match(/\d+/)?.[0] ?? '';

const PT: Record<string, (en: string) => string> = {
  isEmail: () => 'deve ser um e-mail válido',
  isNotEmpty: () => 'é obrigatório',
  isDefined: () => 'é obrigatório',
  isString: () => 'deve ser um texto',
  minLength: (en) => `deve ter pelo menos ${num(en)} caracteres`,
  maxLength: (en) => `deve ter no máximo ${num(en)} caracteres`,
  length: () => 'tem um tamanho inválido',
  isUUID: () => 'deve ser um identificador válido',
  isInt: () => 'deve ser um número inteiro',
  isNumber: () => 'deve ser um número',
  isPositive: () => 'deve ser maior que zero',
  min: (en) => `deve ser no mínimo ${num(en)}`,
  max: (en) => `deve ser no máximo ${num(en)}`,
  isIn: () => 'tem um valor que não é aceito',
  isEnum: () => 'tem um valor que não é aceito',
  isBoolean: () => 'deve ser verdadeiro ou falso',
  isArray: () => 'deve ser uma lista',
  arrayMinSize: (en) => `deve ter pelo menos ${num(en)} item(ns)`,
  arrayMaxSize: (en) => `deve ter no máximo ${num(en)} itens`,
  arrayNotEmpty: () => 'não pode ser uma lista vazia',
  isDateString: () => 'deve ser uma data válida',
  isISO8601: () => 'deve ser uma data válida',
  isHexColor: () => 'deve ser uma cor válida (ex.: #5B8E7D)',
  isUrl: () => 'deve ser um endereço válido',
  isObject: () => 'deve ser um objeto',
  matches: () => 'está em um formato inválido',
  whitelistValidation: () => 'não é um campo aceito',
  nestedValidation: () => 'tem itens inválidos',
};

export function translateConstraint(rule: string, message: string): string {
  if (!DEFAULT_EN.test(message)) return message; // mensagem própria do DTO
  return PT[rule]?.(message) ?? 'é inválido';
}
