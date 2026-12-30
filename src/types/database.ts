export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type CargoUsuario = 'proprietario' | 'gerente' | 'operador' | 'tecnico';
export type FuncaoCartao = 'credito' | 'debito' | 'ambos';
export type FormaPagamentoEntrada =
  | 'dinheiro'
  | 'pix'
  | 'cartao_debito'
  | 'cartao_credito'
  | 'boleto'
  | 'a_prazo'
  | 'transferencia';
export type FormaPagamentoVenda =
  | 'dinheiro'
  | 'pix'
  | 'cartao_debito'
  | 'cartao_credito'
  | 'dinheiro_prazo'
  | 'misto';
export type FormaPagamentoFinanceiro =
  | FormaPagamentoEntrada
  | 'dinheiro_prazo'
  | 'misto';
export type StatusPagamentoEntrada = 'pago' | 'pendente';
export type StatusPagamentoVenda = 'pago' | 'pendente' | 'parcial';
export type StatusVenda = 'concluida' | 'cancelada';
export type TipoDocumentoCodigo = 'venda' | 'servico';
export type StatusOrdemServico =
  | 'aberta'
  | 'em_analise'
  | 'aguardando_peca'
  | 'aguardando_aprovacao'
  | 'aprovada'
  | 'em_reparo'
  | 'pronta'
  | 'entregue'
  | 'cancelada';
export type TipoItemOS = 'servico' | 'peca';
export type TipoLancamentoFinanceiro = 'receita' | 'despesa';
export type OrigemLancamentoFinanceiro =
  | 'venda'
  | 'servico'
  | 'entrada_estoque'
  | 'custo_peca_os'
  | 'despesa_avulsa'
  | 'receita_avulsa'
  | 'estorno';
export type StatusLancamentoFinanceiro = 'pendente' | 'pago' | 'cancelado';
export type PrioridadeTarefa = 'baixa' | 'media' | 'alta';
export type StatusTarefa = 'pendente' | 'em_andamento' | 'concluida';
export type StatusPedidoCliente = 'pendente' | 'entregue' | 'cancelado';

export interface Database {
  public: {
    Tables: {
      lojas: {
        Row: {
          id: string;
          nome: string;
          meta_mensal: number;
          instagram: string | null;
          telefone: string | null;
          endereco: string | null;
          cnpj: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          nome: string;
          meta_mensal?: number;
          instagram?: string | null;
          telefone?: string | null;
          endereco?: string | null;
          cnpj?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          nome?: string;
          meta_mensal?: number;
          instagram?: string | null;
          telefone?: string | null;
          endereco?: string | null;
          cnpj?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      perfis_usuario: {
        Row: {
          id: string;
          loja_id: string;
          nome: string;
          email: string | null;
          telefone: string | null;
          link: string | null;
          cargo: CargoUsuario;
          ativo: boolean;
          avatar_url: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          loja_id: string;
          nome: string;
          email?: string | null;
          telefone?: string | null;
          link?: string | null;
          cargo?: CargoUsuario;
          ativo?: boolean;
          avatar_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          nome?: string;
          email?: string | null;
          telefone?: string | null;
          link?: string | null;
          avatar_url?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      categorias: {
        Row: {
          id: string;
          loja_id: string;
          parent_id: string | null;
          nome: string;
          icone: string;
          mostrar_atalho_inicial: boolean;
          mostrar_atalho_estoque: boolean;
          ativa: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          loja_id: string;
          parent_id?: string | null;
          nome: string;
          icone?: string;
          mostrar_atalho_inicial?: boolean;
          mostrar_atalho_estoque?: boolean;
          ativa?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          parent_id?: string | null;
          nome?: string;
          icone?: string;
          mostrar_atalho_inicial?: boolean;
          mostrar_atalho_estoque?: boolean;
          ativa?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      produtos: {
        Row: {
          id: string;
          loja_id: string;
          categoria_id: string;
          nome: string;
          nome_normalizado: string;
          codigo_barras: string | null;
          descricao: string | null;
          estrelas: number;
          estoque_atual: number;
          estoque_minimo: number;
          custo_medio: number;
          preco_venda: number;
          possui_garantia: boolean;
          dias_garantia: number;
          pendente_acerto_entrada: boolean;
          ativo: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          loja_id: string;
          categoria_id: string;
          nome: string;
          nome_normalizado?: string;
          codigo_barras?: string | null;
          descricao?: string | null;
          estrelas?: number;
          estoque_atual?: number;
          estoque_minimo?: number;
          custo_medio?: number;
          preco_venda?: number;
          possui_garantia?: boolean;
          dias_garantia?: number;
          pendente_acerto_entrada?: boolean;
          ativo?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          categoria_id?: string;
          nome?: string;
          nome_normalizado?: string;
          codigo_barras?: string | null;
          descricao?: string | null;
          estrelas?: number;
          estoque_atual?: number;
          estoque_minimo?: number;
          custo_medio?: number;
          preco_venda?: number;
          possui_garantia?: boolean;
          dias_garantia?: number;
          pendente_acerto_entrada?: boolean;
          ativo?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      fornecedores: {
        Row: {
          id: string;
          loja_id: string;
          nome: string;
          documento: string | null;
          telefone: string | null;
          email: string | null;
          contato: string | null;
          observacoes: string | null;
          ativo: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          loja_id: string;
          nome: string;
          documento?: string | null;
          telefone?: string | null;
          email?: string | null;
          contato?: string | null;
          observacoes?: string | null;
          ativo?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          nome?: string;
          documento?: string | null;
          telefone?: string | null;
          email?: string | null;
          contato?: string | null;
          observacoes?: string | null;
          ativo?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      cartoes: {
        Row: {
          id: string;
          loja_id: string;
          nome: string;
          bandeira: string | null;
          funcao: FuncaoCartao;
          ultimos_4: string | null;
          dia_fechamento: number | null;
          dia_vencimento: number | null;
          limite: number | null;
          saldo_fatura: number;
          ativo: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          loja_id: string;
          nome: string;
          bandeira?: string | null;
          funcao?: FuncaoCartao;
          ultimos_4?: string | null;
          dia_fechamento?: number | null;
          dia_vencimento?: number | null;
          limite?: number | null;
          saldo_fatura?: number;
          ativo?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          nome?: string;
          bandeira?: string | null;
          funcao?: FuncaoCartao;
          ultimos_4?: string | null;
          dia_fechamento?: number | null;
          dia_vencimento?: number | null;
          limite?: number | null;
          saldo_fatura?: number;
          ativo?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      entradas_estoque: {
        Row: {
          id: string;
          loja_id: string;
          produto_id: string;
          fornecedor_id: string | null;
          cartao_id: string | null;
          quantidade: number;
          custo_unitario: number;
          valor_total: number;
          valor_revenda: number | null;
          data_entrada: string;
          forma_pagamento: FormaPagamentoEntrada;
          status_pagamento: StatusPagamentoEntrada;
          data_vencimento: string | null;
          data_pagamento: string | null;
          nota_fiscal: string | null;
          observacoes: string | null;
          criado_por: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          loja_id: string;
          produto_id: string;
          fornecedor_id?: string | null;
          cartao_id?: string | null;
          quantidade: number;
          custo_unitario: number;
          valor_total: number;
          valor_revenda?: number | null;
          data_entrada?: string;
          forma_pagamento?: FormaPagamentoEntrada;
          status_pagamento?: StatusPagamentoEntrada;
          data_vencimento?: string | null;
          data_pagamento?: string | null;
          nota_fiscal?: string | null;
          observacoes?: string | null;
          criado_por?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          fornecedor_id?: string | null;
          cartao_id?: string | null;
          quantidade?: number;
          custo_unitario?: number;
          valor_total?: number;
          valor_revenda?: number | null;
          data_entrada?: string;
          forma_pagamento?: FormaPagamentoEntrada;
          status_pagamento?: StatusPagamentoEntrada;
          data_vencimento?: string | null;
          data_pagamento?: string | null;
          nota_fiscal?: string | null;
          observacoes?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      clientes: {
        Row: {
          id: string;
          loja_id: string;
          nome: string;
          nome_normalizado: string;
          telefone: string | null;
          telefone_normalizado: string;
          cpf_cnpj: string | null;
          email: string | null;
          endereco: string | null;
          anotacoes_internas: string | null;
          arquivado: boolean;
          arquivado_em: string | null;
          anonimizado: boolean;
          anonimizado_em: string | null;
          ultima_movimentacao_em: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          loja_id: string;
          nome: string;
          nome_normalizado?: string;
          telefone?: string | null;
          telefone_normalizado?: string;
          cpf_cnpj?: string | null;
          email?: string | null;
          endereco?: string | null;
          anotacoes_internas?: string | null;
          arquivado?: boolean;
          arquivado_em?: string | null;
          anonimizado?: boolean;
          anonimizado_em?: string | null;
          ultima_movimentacao_em?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          nome?: string;
          nome_normalizado?: string;
          telefone?: string | null;
          telefone_normalizado?: string;
          cpf_cnpj?: string | null;
          email?: string | null;
          endereco?: string | null;
          anotacoes_internas?: string | null;
          arquivado?: boolean;
          arquivado_em?: string | null;
          anonimizado?: boolean;
          anonimizado_em?: string | null;
          ultima_movimentacao_em?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      codigos_unicos_documento: {
        Row: {
          codigo: string;
          loja_id: string;
          tipo_documento: TipoDocumentoCodigo;
          documento_id: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      vendas: {
        Row: {
          id: string;
          loja_id: string;
          codigo: string;
          cliente_id: string | null;
          data_venda: string;
          forma_pagamento: FormaPagamentoVenda;
          status: StatusVenda;
          subtotal: number;
          desconto: number;
          acrescimo: number;
          valor_total: number;
          valor_pago: number;
          parcelas: Json;
          servicos_avulsos: Json;
          status_pagamento: StatusPagamentoVenda;
          data_vencimento: string | null;
          data_pagamento: string | null;
          possui_estoque_insuficiente: boolean;
          observacoes_cliente: string | null;
          anotacoes_internas: string | null;
          criado_por: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          loja_id: string;
          codigo: string;
          cliente_id?: string | null;
          data_venda?: string;
          forma_pagamento: FormaPagamentoVenda;
          status?: StatusVenda;
          subtotal?: number;
          desconto?: number;
          acrescimo?: number;
          valor_total?: number;
          valor_pago?: number;
          parcelas?: Json;
          servicos_avulsos?: Json;
          status_pagamento?: StatusPagamentoVenda;
          data_vencimento?: string | null;
          data_pagamento?: string | null;
          possui_estoque_insuficiente?: boolean;
          observacoes_cliente?: string | null;
          anotacoes_internas?: string | null;
          criado_por?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          cliente_id?: string | null;
          data_venda?: string;
          forma_pagamento?: FormaPagamentoVenda;
          status?: StatusVenda;
          subtotal?: number;
          desconto?: number;
          acrescimo?: number;
          valor_total?: number;
          valor_pago?: number;
          parcelas?: Json;
          servicos_avulsos?: Json;
          status_pagamento?: StatusPagamentoVenda;
          data_vencimento?: string | null;
          data_pagamento?: string | null;
          possui_estoque_insuficiente?: boolean;
          observacoes_cliente?: string | null;
          anotacoes_internas?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      venda_itens: {
        Row: {
          id: string;
          loja_id: string;
          venda_id: string;
          produto_id: string;
          descricao_produto: string;
          quantidade: number;
          preco_unitario: number;
          custo_unitario_congelado: number;
          desconto_item: number;
          valor_total: number;
          possui_garantia_congelada: boolean;
          dias_garantia_congelados: number;
          data_fim_garantia: string | null;
          estoque_insuficiente: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          loja_id: string;
          venda_id: string;
          produto_id: string;
          descricao_produto: string;
          quantidade: number;
          preco_unitario: number;
          custo_unitario_congelado?: number;
          desconto_item?: number;
          valor_total: number;
          possui_garantia_congelada?: boolean;
          dias_garantia_congelados?: number;
          data_fim_garantia?: string | null;
          estoque_insuficiente?: boolean;
          created_at?: string;
        };
        Update: {
          descricao_produto?: string;
          quantidade?: number;
          preco_unitario?: number;
          custo_unitario_congelado?: number;
          desconto_item?: number;
          valor_total?: number;
          possui_garantia_congelada?: boolean;
          dias_garantia_congelados?: number;
          data_fim_garantia?: string | null;
          estoque_insuficiente?: boolean;
        };
        Relationships: [];
      };
      ordens_servico: {
        Row: {
          id: string;
          loja_id: string;
          codigo: string;
          cliente_id: string;
          equipamento: string;
          marca_modelo: string | null;
          cor_aparelho: string | null;
          estado_fisico: string | null;
          numero_serie: string | null;
          defeito_relatado: string;
          diagnostico_tecnico: string | null;
          checklist_entrada: Json;
          status: StatusOrdemServico;
          data_entrada: string;
          data_previsao: string | null;
          data_entrega: string | null;
          possui_garantia: boolean;
          dias_garantia: number;
          data_fim_garantia: string | null;
          valor_mao_obra: number;
          valor_pecas: number;
          desconto: number;
          valor_total: number;
          observacoes_cliente: string | null;
          anotacoes_internas: string | null;
          criado_por: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          loja_id: string;
          codigo: string;
          cliente_id: string;
          equipamento: string;
          marca_modelo?: string | null;
          cor_aparelho?: string | null;
          estado_fisico?: string | null;
          numero_serie?: string | null;
          defeito_relatado: string;
          diagnostico_tecnico?: string | null;
          checklist_entrada?: Json;
          status?: StatusOrdemServico;
          data_entrada?: string;
          data_previsao?: string | null;
          data_entrega?: string | null;
          possui_garantia?: boolean;
          dias_garantia?: number;
          data_fim_garantia?: string | null;
          valor_mao_obra?: number;
          valor_pecas?: number;
          desconto?: number;
          valor_total?: number;
          observacoes_cliente?: string | null;
          anotacoes_internas?: string | null;
          criado_por?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          cliente_id?: string;
          equipamento?: string;
          marca_modelo?: string | null;
          cor_aparelho?: string | null;
          estado_fisico?: string | null;
          numero_serie?: string | null;
          defeito_relatado?: string;
          diagnostico_tecnico?: string | null;
          checklist_entrada?: Json;
          status?: StatusOrdemServico;
          data_entrada?: string;
          data_previsao?: string | null;
          data_entrega?: string | null;
          possui_garantia?: boolean;
          dias_garantia?: number;
          data_fim_garantia?: string | null;
          valor_mao_obra?: number;
          valor_pecas?: number;
          desconto?: number;
          valor_total?: number;
          observacoes_cliente?: string | null;
          anotacoes_internas?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      os_servicos_itens: {
        Row: {
          id: string;
          loja_id: string;
          ordem_servico_id: string;
          tipo: TipoItemOS;
          descricao: string;
          fornecedor_id: string | null;
          cartao_id: string | null;
          quantidade: number;
          custo_unitario: number;
          preco_unitario: number;
          valor_total: number;
          possui_garantia: boolean;
          dias_garantia: number;
          data_compra_peca: string | null;
          lancamento_custo_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          loja_id: string;
          ordem_servico_id: string;
          tipo: TipoItemOS;
          descricao: string;
          fornecedor_id?: string | null;
          cartao_id?: string | null;
          quantidade?: number;
          custo_unitario?: number;
          preco_unitario?: number;
          valor_total?: number;
          possui_garantia?: boolean;
          dias_garantia?: number;
          data_compra_peca?: string | null;
          lancamento_custo_id?: string | null;
          created_at?: string;
        };
        Update: {
          tipo?: TipoItemOS;
          descricao?: string;
          fornecedor_id?: string | null;
          cartao_id?: string | null;
          quantidade?: number;
          custo_unitario?: number;
          preco_unitario?: number;
          valor_total?: number;
          possui_garantia?: boolean;
          dias_garantia?: number;
          data_compra_peca?: string | null;
          lancamento_custo_id?: string | null;
        };
        Relationships: [];
      };
      lancamentos_financeiros: {
        Row: {
          id: string;
          loja_id: string;
          tipo: TipoLancamentoFinanceiro;
          origem: OrigemLancamentoFinanceiro;
          descricao: string;
          categoria_financeira: string | null;
          valor: number;
          status: StatusLancamentoFinanceiro;
          forma_pagamento: FormaPagamentoFinanceiro | null;
          data_competencia: string;
          data_vencimento: string | null;
          data_pagamento: string | null;
          cliente_id: string | null;
          fornecedor_id: string | null;
          cartao_id: string | null;
          venda_id: string | null;
          entrada_estoque_id: string | null;
          ordem_servico_id: string | null;
          anotacoes_internas: string | null;
          criado_por: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          loja_id: string;
          tipo: TipoLancamentoFinanceiro;
          origem: OrigemLancamentoFinanceiro;
          descricao: string;
          categoria_financeira?: string | null;
          valor: number;
          status?: StatusLancamentoFinanceiro;
          forma_pagamento?: FormaPagamentoFinanceiro | null;
          data_competencia?: string;
          data_vencimento?: string | null;
          data_pagamento?: string | null;
          cliente_id?: string | null;
          fornecedor_id?: string | null;
          cartao_id?: string | null;
          venda_id?: string | null;
          entrada_estoque_id?: string | null;
          ordem_servico_id?: string | null;
          anotacoes_internas?: string | null;
          criado_por?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          tipo?: TipoLancamentoFinanceiro;
          origem?: OrigemLancamentoFinanceiro;
          descricao?: string;
          categoria_financeira?: string | null;
          valor?: number;
          status?: StatusLancamentoFinanceiro;
          forma_pagamento?: FormaPagamentoFinanceiro | null;
          data_competencia?: string;
          data_vencimento?: string | null;
          data_pagamento?: string | null;
          cliente_id?: string | null;
          fornecedor_id?: string | null;
          cartao_id?: string | null;
          venda_id?: string | null;
          entrada_estoque_id?: string | null;
          ordem_servico_id?: string | null;
          anotacoes_internas?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      pedidos_cliente: {
        Row: {
          id: string;
          loja_id: string;
          cliente_id: string;
          descricao: string;
          valor_estimado: number;
          data_pedido: string;
          data_previsao: string | null;
          data_entrega: string | null;
          status: StatusPedidoCliente;
          anotacoes_internas: string | null;
          criado_por: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          loja_id: string;
          cliente_id: string;
          descricao: string;
          valor_estimado?: number;
          data_pedido?: string;
          data_previsao?: string | null;
          data_entrega?: string | null;
          status?: StatusPedidoCliente;
          anotacoes_internas?: string | null;
          criado_por?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          descricao?: string;
          valor_estimado?: number;
          data_pedido?: string;
          data_previsao?: string | null;
          data_entrega?: string | null;
          status?: StatusPedidoCliente;
          anotacoes_internas?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      tarefas: {
        Row: {
          id: string;
          loja_id: string;
          titulo: string;
          descricao: string | null;
          prioridade: PrioridadeTarefa;
          status: StatusTarefa;
          data_vencimento: string | null;
          concluida_em: string | null;
          responsavel_id: string | null;
          criado_por: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          loja_id: string;
          titulo: string;
          descricao?: string | null;
          prioridade?: PrioridadeTarefa;
          status?: StatusTarefa;
          data_vencimento?: string | null;
          concluida_em?: string | null;
          responsavel_id?: string | null;
          criado_por?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          titulo?: string;
          descricao?: string | null;
          prioridade?: PrioridadeTarefa;
          status?: StatusTarefa;
          data_vencimento?: string | null;
          concluida_em?: string | null;
          responsavel_id?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      reservar_codigo_servico: {
        Args: {
          p_os_id: string;
          p_data_entrada?: string;
        };
        Returns: string;
      };
      registrar_venda: {
        Args: {
          p_itens: Json;
          p_cliente_id?: string | null;
          p_forma_pagamento?: FormaPagamentoVenda;
          p_data_venda?: string;
          p_desconto?: number;
          p_data_vencimento?: string | null;
          p_data_pagamento?: string | null;
          p_confirmar_estoque_insuficiente?: boolean;
          p_observacoes_cliente?: string | null;
          p_anotacoes_internas?: string | null;
        };
        Returns: Json;
      };
      editar_venda: {
        Args: {
          p_venda_id: string;
          p_itens: Json;
          p_cliente_id?: string | null;
          p_forma_pagamento?: FormaPagamentoVenda;
          p_data_venda?: string | null;
          p_desconto?: number;
          p_data_vencimento?: string | null;
          p_data_pagamento?: string | null;
          p_confirmar_estoque_insuficiente?: boolean;
          p_observacoes_cliente?: string | null;
          p_anotacoes_internas?: string | null;
        };
        Returns: Json;
      };
      excluir_venda: {
        Args: {
          p_venda_id: string;
        };
        Returns: Json;
      };
      registrar_entrada_estoque: {
        Args: {
          p_produto_id: string;
          p_quantidade: number;
          p_custo_unitario: number;
          p_data_entrada?: string;
          p_fornecedor_id?: string | null;
          p_cartao_id?: string | null;
          p_forma_pagamento?: FormaPagamentoEntrada;
          p_status_pagamento?: StatusPagamentoEntrada;
          p_data_vencimento?: string | null;
          p_data_pagamento?: string | null;
          p_nota_fiscal?: string | null;
          p_observacoes?: string | null;
        };
        Returns: Json;
      };
      editar_entrada_estoque: {
        Args: {
          p_entrada_id: string;
          p_quantidade: number;
          p_custo_unitario: number;
          p_data_entrada?: string | null;
          p_fornecedor_id?: string | null;
          p_cartao_id?: string | null;
          p_forma_pagamento?: FormaPagamentoEntrada | null;
          p_status_pagamento?: StatusPagamentoEntrada | null;
          p_data_vencimento?: string | null;
          p_data_pagamento?: string | null;
          p_nota_fiscal?: string | null;
          p_observacoes?: string | null;
        };
        Returns: Json;
      };
      excluir_entrada_estoque: {
        Args: {
          p_entrada_id: string;
        };
        Returns: Json;
      };
      lancar_custo_peca_os: {
        Args: {
          p_os_servico_item_id: string;
          p_status_pagamento?: StatusPagamentoEntrada;
          p_data_vencimento?: string | null;
          p_data_pagamento?: string | null;
          p_forma_pagamento?: FormaPagamentoFinanceiro | null;
        };
        Returns: Json;
      };
      arquivar_clientes_inativos: {
        Args: {
          p_referencia?: string;
        };
        Returns: Json;
      };
      excluir_cliente_seguro: {
        Args: {
          p_cliente_id: string;
          p_referencia?: string;
        };
        Returns: Json;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
