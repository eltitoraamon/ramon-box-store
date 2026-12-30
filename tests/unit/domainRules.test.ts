import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  calcularCustoMedioPonderado,
  calcularEstoqueMinimoPorEstrelas,
  classificarNivelEstoque,
  CODIGO_DOCUMENTO_REGEX,
  isValidCodigoDocumento,
  normalizarNome,
  normalizarTelefone,
} from '../../src/lib/domainRules';

describe('RN-001 / D1 — Estoque mínimo e alerta por estrelas', () => {
  it('calcula mínimo como estrelas - 1 (clamp 1..4)', () => {
    assert.equal(calcularEstoqueMinimoPorEstrelas(1), 0);
    assert.equal(calcularEstoqueMinimoPorEstrelas(2), 1);
    assert.equal(calcularEstoqueMinimoPorEstrelas(3), 2);
    assert.equal(calcularEstoqueMinimoPorEstrelas(4), 3);
    assert.equal(calcularEstoqueMinimoPorEstrelas(0), 0);
    assert.equal(calcularEstoqueMinimoPorEstrelas(9), 3);
  });

  it('exclui produtos 1★ do alerta de estoque baixo (D1)', () => {
    assert.equal(classificarNivelEstoque(0, 1), 'ignorado_1_estrela');
    assert.equal(classificarNivelEstoque(-2, 1), 'ignorado_1_estrela');
    assert.equal(classificarNivelEstoque(5, 1), 'ignorado_1_estrela');
  });

  it('classifica crítico, atenção e normal para 2★..4★', () => {
    // 3★ => mínimo = 2, alerta em 3, normal em >= 4
    assert.equal(classificarNivelEstoque(0, 3), 'critico');
    assert.equal(classificarNivelEstoque(2, 3), 'critico');
    assert.equal(classificarNivelEstoque(3, 3), 'alerta');
    assert.equal(classificarNivelEstoque(4, 3), 'normal');
  });
});

describe('RN-007 — Normalização de nome e telefone', () => {
  it('remove acentos, espaços extras e converte para minúsculas', () => {
    assert.equal(normalizarNome('  João   da  Conceição  '), 'joao da conceicao');
    assert.equal(normalizarNome('ÁÉÍÓÚ ÇÃÕ'), 'aeiou cao');
  });

  it('mantém apenas dígitos no telefone', () => {
    assert.equal(normalizarTelefone('(11) 98765-4321'), '11987654321');
    assert.equal(normalizarTelefone('+55 21 3333-4444'), '552133334444');
    assert.equal(normalizarTelefone(''), '');
  });
});

describe('RN-011 / RN-018 — ID global de 12 caracteres', () => {
  it('aceita códigos válidos DD+L+D+MM+L+D+L+AA+L com L ∈ RAMONBOXSTORE', () => {
    assert.equal(CODIGO_DOCUMENTO_REGEX.test('28R412M7O26E'), true);
    assert.equal(isValidCodigoDocumento('01A001B9X26T'), true);
    assert.equal(isValidCodigoDocumento('31N507S2E26R'), true);
  });

  it('rejeita códigos com tamanho incorreto ou letra fora de RAMONBOXSTORE', () => {
    assert.equal(isValidCodigoDocumento('28Z412M7O26E'), false); // Z inválido
    assert.equal(isValidCodigoDocumento('28R412M7O26'), false); // 11 chars
    assert.equal(isValidCodigoDocumento('28R412M7O26ER'), false); // 13 chars
    assert.equal(isValidCodigoDocumento('28r412m7o26e'), false); // minúscula
    assert.equal(isValidCodigoDocumento('A8R412M7O26E'), false); // DD inválido
  });
});

describe('RN-005 — Custo médio ponderado', () => {
  it('calcula média ponderada arredondada para 2 casas decimais', () => {
    // (10 * 20 + 5 * 35) / 15 = 375 / 15 = 25.00
    assert.equal(
      calcularCustoMedioPonderado({
        estoqueAtual: 10,
        custoMedioAtual: 20,
        quantidadeEntrada: 5,
        custoUnitarioEntrada: 35,
      }),
      25
    );
    // (3 * 10 + 2 * 13.33) / 5 = 56.66 / 5 = 11.332 -> 11.33
    assert.equal(
      calcularCustoMedioPonderado({
        estoqueAtual: 3,
        custoMedioAtual: 10,
        quantidadeEntrada: 2,
        custoUnitarioEntrada: 13.33,
      }),
      11.33
    );
  });

  it('assume custo da nova entrada quando estoque anterior <= 0', () => {
    assert.equal(
      calcularCustoMedioPonderado({
        estoqueAtual: 0,
        custoMedioAtual: 99,
        quantidadeEntrada: 4,
        custoUnitarioEntrada: 18.5,
      }),
      18.5
    );
    assert.equal(
      calcularCustoMedioPonderado({
        estoqueAtual: -2,
        custoMedioAtual: 50,
        quantidadeEntrada: 5,
        custoUnitarioEntrada: 22.9,
      }),
      22.9
    );
  });

  it('rejeita quantidade <= 0 ou custo negativo', () => {
    assert.throws(() =>
      calcularCustoMedioPonderado({
        estoqueAtual: 5,
        custoMedioAtual: 10,
        quantidadeEntrada: 0,
        custoUnitarioEntrada: 10,
      })
    );
    assert.throws(() =>
      calcularCustoMedioPonderado({
        estoqueAtual: 5,
        custoMedioAtual: 10,
        quantidadeEntrada: 2,
        custoUnitarioEntrada: -1,
      })
    );
  });
});
