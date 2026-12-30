require('dotenv').config();
const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const axios = require('axios');
const bcrypt = require('bcrypt');
const multer = require('multer');
const path = require('path');
const saltRounds = 10;
const ExcelJS = require('exceljs');
const webpush = require('web-push');

if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    webpush.setVapidDetails(
        process.env.VAPID_SUBJECT || 'mailto:suporte@akaedns.com.br',
        process.env.VAPID_PUBLIC_KEY,
        process.env.VAPID_PRIVATE_KEY
    );
}

const app = express();
app.use(cors({
    origin: '*', // Permite requisições do seu frontend (Vite)
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-usuario-nivel']
}));

// CONFIGURAÇÃO: Aumentado o limite de recepção de JSON para suportar strings pesadas de Base64 (Assinatura Digital)
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// --- CONFIGURAÇÃO DE UPLOADS (FOTOS) ---
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'uploads/');
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});

const filtroDocumentos = (req, file, cb) => {
    // Adiciona suporte a extensões e mimetypes de XML
    const extensoesPermitidas = /jpeg|jpg|png|pdf|xml/;
    const mimetypesPermitidos = /image\/(jpeg|jpg|png)|application\/pdf|application\/xml|text\/xml/;

    const extname = extensoesPermitidas.test(path.extname(file.originalname).toLowerCase());
    const mimetype = mimetypesPermitidos.test(file.mimetype);

    if (mimetype || extname) {
        return cb(null, true);
    } else {
        cb(new Error('Erro: O sistema aceita apenas arquivos no formato PDF, XML ou Imagem (JPEG, JPG, PNG)!'));
    }
};

// Instância do multer específica para documentos
const uploadDocumento = multer({
    storage: storage,
    fileFilter: filtroDocumentos,
    limits: { fileSize: 15 * 1024 * 1024 } // Limite de 15MB para PDFs maiores
});

const upload = multer({
    storage: storage,
    limits: { fileSize: 10 * 1024 * 1024 }
});

// --- CONFIGURAÇÃO DE UPLOADS (CERTIFICADOS DE CALIBRAÇÃO) ---
const pastaCalibracoes = path.join(__dirname, 'uploads', 'certificados');
const fs = require('fs');
if (!fs.existsSync(pastaCalibracoes)) {
    fs.mkdirSync(pastaCalibracoes, { recursive: true });
}

const storageCalibracoes = multer.diskStorage({
    destination: (req, file, cb) => cb(null, pastaCalibracoes),
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname);
        const limpo = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9]/g, '_');
        cb(null, `calib-${Date.now()}-${limpo}${ext}`);
    }
});

const uploadCertificado = multer({
    storage: storageCalibracoes,
    fileFilter: filtroDocumentos,
    limits: { fileSize: 20 * 1024 * 1024 } // 20MB para suportar laudos com múltiplas páginas
});

// -------------------------------------------------------------------------
// CONFIGURAÇÃO DO BANCO DE DADOS (POOLED CONTRA ECONNRESET)
// -------------------------------------------------------------------------
const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: process.env.DB_NAME,
    timezone: '-03:00',
    dateStrings: true,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

const db = {
    query: (sql, params, callback) => {
        if (typeof params === 'function') {
            callback = params;
            params = [];
        }
        pool.query(sql, params, callback);
    },
    beginTransaction: (callback) => pool.getConnection((err, conn) => {
        if (err) return callback(err);
        conn.beginTransaction((err) => {
            if (err) { conn.release(); return callback(err); }
            conn.query = conn.query.bind(conn);
            callback(null, conn);
        });
    })
};

console.log('✅ Pool de conexões do MySQL configurado contra ECONNRESET!');

// -------------------------------------------------------------------------
// MIDDLEWARE DE CONTROLE DE ACESSO (RBAC) - VALIDAÇÃO DE PERMISSÕES
// -------------------------------------------------------------------------
const permitirApenas = (niveisPermitidos) => {
    return (req, res, next) => {
        const usuarioNivel = req.headers['x-usuario-nivel'];

        if (!usuarioNivel) {
            return res.status(401).json({ error: "Acesso não autorizado: Cabeçalho de privilégio ausente." });
        }

        const nivelLimpo = usuarioNivel.toLowerCase().trim();

        if (niveisPermitidos.includes(nivelLimpo)) {
            next();
        } else {
            console.warn(`⚠️ Bloqueio de Segurança: Nível '${nivelLimpo}' tentou acessar rota restrita: ${req.method} ${req.originalUrl}`);
            return res.status(403).json({ error: "Acesso negado: Seu perfil de usuário não tem permissão para esta ação." });
        }
    };
};

// TESTE HORA
app.get('/api/testar-horario', (req, res) => {
    const horaNode = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const horaNodeUTC = new Date().toISOString();

    db.query("SELECT NOW() AS hora_banco, NOW() - INTERVAL 0 HOUR AS data_hora_banco", (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        
        res.json({
            horario_servidor_node: horaNode,
            horario_utc_node: horaNodeUTC,
            horario_banco_mysql: result[0].hora_banco
        });
    });
});

// -------------------------------------------------------------------------
// DASHBOARD - MÉTRICAS COM SUPORTE A FILTRO DE DATA
// -------------------------------------------------------------------------
app.get('/api/stats', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { data_inicio, data_fim } = req.query;

    let filtroChamadosData = '';
    let filtroAberturaData = '';
    let paramsData = [];

    // Cláusula limpa com AND e apenas data (YYYY-MM-DD) para campos DATE puros
    let filtroAndDataEmissao = '';
    let filtroAndDataCompetencia = '';
    let paramsDataPura = [];

    if (data_inicio && data_fim) {
        filtroChamadosData = ` AND data_abertura BETWEEN ? AND ?`;
        filtroAberturaData = ` WHERE data_abertura BETWEEN ? AND ?`;
        paramsData = [`${data_inicio} 00:00:00`, `${data_fim} 23:59:59`];

        filtroAndDataEmissao = ` AND DATE(data_emissao) BETWEEN ? AND ?`;
        filtroAndDataCompetencia = ` AND DATE(data_competencia) BETWEEN ? AND ?`;
        paramsDataPura = [data_inicio, data_fim];
    }

    const queries = {
        totalEquipamentos: "SELECT COUNT(*) as total FROM equipamentos",
        
        chamadosAbertos: `SELECT COUNT(*) as total FROM chamados WHERE status = 'Aberto'${filtroChamadosData}`,
        chamadosAndamento: `SELECT COUNT(*) as total FROM chamados WHERE status = 'Em Atendimento'${filtroChamadosData}`,
        chamadosExternos: `SELECT COUNT(*) as total FROM chamados WHERE (status = 'Aguardando Externa' OR em_manutencao_externa = 1)${filtroChamadosData}`,
        chamadosConcluidos: `SELECT COUNT(*) as total FROM chamados WHERE status = 'Concluído'${filtroChamadosData}`,

        // 🚚 LISTA COMPLETA DEDICADA DE ATIVOS EM CUSTÓDIA EXTERNA (COM NOME REAL, PATRIMÔNIO E DIAS NA RUA)
        chamadosExternosLista: `
            SELECT 
                c.id, 
                c.titulo, 
                c.status, 
                c.em_manutencao_externa, 
                c.data_abertura,
                c.data_saida_externa,
                DATEDIFF(NOW(), COALESCE(c.data_saida_externa, c.data_abertura)) AS dias_na_rua,
                COALESCE(f.nome_fantasia, f.razao_social, 'Prestador Não Vinculado') AS fornecedor_nome,
                e.nome AS equipamento_nome,
                e.patrimonio AS equipamento_patrimonio,
                s.nome AS setor_origem_nome
            FROM chamados c
            LEFT JOIN equipamentos e ON c.equipamento_id = e.id
            LEFT JOIN setores s ON e.setor_id = s.id
            LEFT JOIN fornecedores f ON COALESCE(c.fornecedor_externo_id, c.fornecedor_id) = f.id
            WHERE (c.status = 'Aguardando Externa' OR c.em_manutencao_externa = 1)
              AND c.status != 'Concluído'
            ${filtroChamadosData ? filtroChamadosData.replace('data_abertura', 'c.data_abertura') : ''}
            ORDER BY dias_na_rua DESC, c.id DESC`,
            
        preventivasAtrasadas: `
            SELECT COUNT(*) as total FROM equipamentos
            WHERE periodicidade_preventiva > 0
            AND data_ultima_preventiva IS NOT NULL
            AND DATE_ADD(data_ultima_preventiva, INTERVAL periodicidade_preventiva DAY) 
                BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 15 DAY)`,
        
        // 🚨 TOP 5 ATIVOS COM RASTREABILIDADE PATRIMONIAL NO EIXO DO GRÁFICO
        porEquipamento: `
            SELECT 
                CONCAT(e.nome, ' (Pat: ', COALESCE(NULLIF(e.patrimonio, ''), 'S/P'), ')') AS nome,
                COUNT(c.id) AS total
            FROM chamados c 
            JOIN equipamentos e ON c.equipamento_id = e.id
            ${filtroAberturaData}
            GROUP BY e.id, e.nome, e.patrimonio
            ORDER BY total DESC 
            LIMIT 5`,

        porTecnico: `
            SELECT tecnico_responsavel as nome, COUNT(*) as total
            FROM chamados WHERE tecnico_responsavel IS NOT NULL AND tecnico_responsavel != ''
            ${filtroChamadosData}
            GROUP BY tecnico_responsavel ORDER BY total DESC`,

        recentes: `
            SELECT c.id, c.titulo, c.status, c.em_manutencao_externa, c.data_abertura, f.nome_fantasia as fornecedor_nome
            FROM chamados c
            LEFT JOIN fornecedores f ON c.fornecedor_id = f.id
            ${filtroAberturaData ? filtroAberturaData.replace('data_abertura', 'c.data_abertura') : ''}
            ORDER BY c.id DESC LIMIT 8`,

        statusAtivos: `
            SELECT 
                SUM(CASE WHEN status = 'Ativo' THEN 1 ELSE 0 END) AS ativos,
                SUM(CASE WHEN status = 'Em Manutenção' THEN 1 ELSE 0 END) AS manutencao,
                SUM(CASE WHEN status = 'Reserva' THEN 1 ELSE 0 END) AS reserva,
                SUM(CASE WHEN status IN ('Inoperante', 'Baixado/Quebrado') THEN 1 ELSE 0 END) AS inoperantes,
                COUNT(*) AS total
            FROM equipamentos`,

        ativosPorSetor: `
            SELECT s.nome AS setor, COUNT(e.id) AS total
            FROM setores s
            INNER JOIN equipamentos e ON e.setor_id = s.id
            GROUP BY s.id, s.nome
            ORDER BY total DESC
            LIMIT 6`,

        indicadoresQualidade: `
            SELECT 
                IFNULL(ROUND(AVG(TIMESTAMPDIFF(MINUTE, data_abertura, data_conclusao) / 60), 1), 0) AS mttr_medio_horas,
                (
                    SELECT ROUND(((SUM(CASE WHEN status IN ('Ativo', 'Reserva') THEN 1 ELSE 0 END) / COUNT(*)) * 100), 1)
                    FROM equipamentos
                ) AS uptime_parque_taxa
            FROM chamados
            WHERE status = 'Concluído' 
              AND data_conclusao IS NOT NULL
              ${filtroChamadosData}`,

        metricasSLA: `
            SELECT 
                IFNULL(ROUND(AVG(TIMESTAMPDIFF(MINUTE, data_abertura, data_conclusao))), 0) AS tma_minutos,
                COUNT(*) AS total_concluidas,
                SUM(CASE 
                    WHEN prioridade = 'Urgente' AND TIMESTAMPDIFF(MINUTE, data_abertura, data_conclusao) <= 120 THEN 1
                    WHEN prioridade = 'Alta'    AND TIMESTAMPDIFF(MINUTE, data_abertura, data_conclusao) <= 360 THEN 1
                    WHEN prioridade = 'Média'   AND TIMESTAMPDIFF(MINUTE, data_abertura, data_conclusao) <= 1440 THEN 1
                    WHEN prioridade = 'Baixa'   AND TIMESTAMPDIFF(MINUTE, data_abertura, data_conclusao) <= 2880 THEN 1
                    ELSE 0 
                END) AS dentro_sla_total,
                IFNULL(ROUND(AVG(CASE WHEN prioridade = 'Urgente' THEN TIMESTAMPDIFF(MINUTE, data_abertura, data_conclusao) END)), 0) AS tma_urgente_min,
                IFNULL(ROUND(AVG(CASE WHEN prioridade = 'Alta' THEN TIMESTAMPDIFF(MINUTE, data_abertura, data_conclusao) END)), 0) AS tma_alta_min,
                IFNULL(ROUND(AVG(CASE WHEN prioridade = 'Média' THEN TIMESTAMPDIFF(MINUTE, data_abertura, data_conclusao) END)), 0) AS tma_media_min,
                IFNULL(ROUND(AVG(CASE WHEN prioridade = 'Baixa' THEN TIMESTAMPDIFF(MINUTE, data_abertura, data_conclusao) END)), 0) AS tma_baixa_min
            FROM chamados
            WHERE status = 'Concluído' 
              AND data_conclusao IS NOT NULL
              ${filtroChamadosData}`,

        valorTotalAlmoxarifado: `
            SELECT IFNULL(SUM(quantidade * valor_unitario), 0) AS total 
            FROM itens_estoque`,

        itensAbaixoMinimo: `
            SELECT id, nome, quantidade, estoque_minimo, valor_unitario
            FROM itens_estoque
            WHERE quantidade <= estoque_minimo
            ORDER BY (estoque_minimo - quantidade) DESC
            LIMIT 5`,

        topPecasConsumidas: `
            SELECT i.nome, SUM(ci.quantidade) AS total_qtd, 
                   IFNULL(SUM(ci.quantidade * ci.valor_unitario_na_epoca), 0) AS total_valor
            FROM chamados_itens ci
            JOIN chamados c ON ci.chamado_id = c.id
            JOIN itens_estoque i ON ci.item_id = i.id
            ${filtroAberturaData ? filtroAberturaData.replace('data_abertura', 'c.data_abertura') : ''}
            GROUP BY i.id, i.nome
            ORDER BY total_qtd DESC
            LIMIT 5`,

        custoPorSetor: `
            SELECT 
                s.nome AS setor,
                IFNULL(SUM(ci.quantidade * ci.valor_unitario_na_epoca), 0) + 
                IFNULL(SUM(c.custo_servico), 0) + 
                IFNULL(SUM(c.valor_servico_externo), 0) AS total_gasto
            FROM setores s
            JOIN chamados c ON c.setor_id = s.id
            LEFT JOIN chamados_itens ci ON ci.chamado_id = c.id
            ${filtroAberturaData ? filtroAberturaData.replace('data_abertura', 'c.data_abertura') : ''}
            GROUP BY s.id, s.nome
            HAVING total_gasto > 0
            ORDER BY total_gasto DESC
            LIMIT 6`,

        gastosPorFornecedor: `
            SELECT 
                f.nome_fantasia AS fornecedor,
                COUNT(c.id) AS total_os,
                IFNULL(SUM(c.custo_servico), 0) + IFNULL(SUM(c.valor_servico_externo), 0) AS total_valor
            FROM fornecedores f
            JOIN chamados c ON c.fornecedor_id = f.id
            ${filtroAberturaData ? filtroAberturaData.replace('data_abertura', 'c.data_abertura') : ''}
            GROUP BY f.id, f.nome_fantasia
            HAVING total_valor > 0
            ORDER BY total_valor DESC
            LIMIT 5`,

        gastoInsumosGerais: `
            SELECT IFNULL(SUM(ci.quantidade * ci.valor_unitario_na_epoca), 0) as total 
            FROM chamados_itens ci
            JOIN chamados c ON ci.chamado_id = c.id
            JOIN itens_estoque i ON ci.item_id = i.id
            WHERE i.tipo != 'Filtro'${filtroChamadosData.replace('data_abertura', 'c.data_abertura')}`,

        gastoTotalEquipamentos: `
            SELECT (
                SELECT IFNULL(SUM(ci.quantidade * ci.valor_unitario_na_epoca), 0)
                FROM chamados_itens ci
                JOIN chamados c ON ci.chamado_id = c.id
                WHERE c.equipamento_id IS NOT NULL${filtroChamadosData.replace('data_abertura', 'c.data_abertura')}
            ) + (
                SELECT IFNULL(SUM(custo_servico), 0)
                FROM chamados
                WHERE equipamento_id IS NOT NULL${filtroChamadosData}
            ) + (
                SELECT IFNULL(SUM(valor), 0)
                FROM equipamentos
            ) as total`,

        gastoTotalEstrutura: `
            SELECT (
                SELECT IFNULL(SUM(ci.quantidade * ci.valor_unitario_na_epoca), 0)
                FROM chamados_itens ci
                JOIN chamados c ON ci.chamado_id = c.id
                WHERE c.equipamento_id IS NULL${filtroChamadosData.replace('data_abertura', 'c.data_abertura')}
            ) + (
                SELECT IFNULL(SUM(custo_servico), 0)
                FROM chamados
                WHERE equipamento_id IS NULL${filtroChamadosData}
            ) as total`,

        savingCompras: `
            SELECT 
                (
                    SELECT IFNULL(SUM(si.quantidade * si.valor_estimado), 0)
                    FROM solicitacoes_compra sc2
                    JOIN solicitacoes_compra_itens si ON si.solicitacao_id = sc2.id
                    WHERE sc2.status IN ('Comprado', 'Entregue')
                    ${filtroAberturaData ? filtroAberturaData.replace('data_abertura', 'sc2.data_solicitacao') : ''}
                ) AS total_estimado,
                (
                    SELECT IFNULL(SUM(nf.valor_total), 0)
                    FROM (
                        SELECT DISTINCT sc3.id, sc3.nota_fiscal_id, sc3.data_solicitacao
                        FROM solicitacoes_compra sc3
                        WHERE sc3.status IN ('Comprado', 'Entregue') AND sc3.nota_fiscal_id IS NOT NULL
                    ) sc_nf
                    JOIN notas_fiscais nf ON nf.id = sc_nf.nota_fiscal_id
                    WHERE 1=1
                    ${filtroAberturaData ? filtroAberturaData.replace('data_abertura', 'sc_nf.data_solicitacao') : ''}
                ) AS total_real,
                (
                    SELECT COUNT(id)
                    FROM solicitacoes_compra sc4
                    WHERE sc4.status IN ('Comprado', 'Entregue')
                    ${filtroAberturaData ? filtroAberturaData.replace('data_abertura', 'sc4.data_solicitacao') : ''}
                ) AS total_pedidos_baixados
        `,

        // 🧾 QUERIES FISCAIS (Sintaxe com AND e DATE)
        totalNotasFiscais: `
            SELECT IFNULL(SUM(valor_total), 0) AS total 
            FROM notas_fiscais 
            WHERE 1=1 ${filtroAndDataEmissao}
        `,

        totalNotasPagas: `
            SELECT IFNULL(SUM(valor_total), 0) AS total 
            FROM notas_fiscais 
            WHERE status = 'Paga' ${filtroAndDataEmissao}
        `,

        totalNotasPendentes: `
            SELECT IFNULL(SUM(valor_total), 0) AS total 
            FROM notas_fiscais 
            WHERE (status = 'Pendente' OR status IS NULL OR status = '') ${filtroAndDataEmissao}
        `,

        totalDespesasPrediais: `
            SELECT IFNULL(SUM(valor_total), 0) AS total 
            FROM despesas_prediais 
            WHERE 1=1 ${filtroAndDataCompetencia}
        `,

        totalOrcamentosAprovados: `
            SELECT IFNULL(SUM(valor_total), 0) AS total 
            FROM orcamentos_externos 
            WHERE status = 'Aprovado Financeiro' ${filtroAndDataEmissao}
        `,

        // 🗓️ CONTAS A PAGAR: QUANTIDADE E VALOR MONETÁRIO (R$)
        boletosVencendoHoje: `
            SELECT COUNT(*) AS total, IFNULL(SUM(valor_boleto), 0) AS valor_total 
            FROM boletos 
            WHERE data_vencimento = CURDATE() AND status_pagamento != 'Pago'
        `,
        boletosAtrasados: `
            SELECT COUNT(*) AS total, IFNULL(SUM(valor_boleto), 0) AS valor_total 
            FROM boletos 
            WHERE data_vencimento < CURDATE() AND status_pagamento != 'Pago'
        `,
        boletosVencendoSemana: `
            SELECT COUNT(*) AS total, IFNULL(SUM(valor_boleto), 0) AS valor_total 
            FROM boletos 
            WHERE data_vencimento BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY) 
              AND status_pagamento != 'Pago'
        `
    };

    const promises = Object.keys(queries).map(key => {
        return new Promise((resolve) => {
            const requerDataDateTime = [
                'chamadosAbertos',
                'chamadosAndamento',
                'chamadosExternos',
                'chamadosExternosLista',
                'chamadosConcluidos',
                'porEquipamento',
                'porTecnico',
                'recentes',
                'indicadoresQualidade',
                'metricasSLA',
                'topPecasConsumidas',
                'custoPorSetor',
                'gastosPorFornecedor',
                'gastoInsumosGerais',
                'gastoTotalEquipamentos',
                'gastoTotalEstrutura',
                'savingCompras'
            ].includes(key);

            const requerDataPura = [
                'totalNotasFiscais',
                'totalNotasPagas',
                'totalNotasPendentes',
                'totalDespesasPrediais',
                'totalOrcamentosAprovados'
            ].includes(key);

            let queryParams = [];
            if (requerDataDateTime && paramsData.length > 0) {
                queryParams = (key === 'gastoTotalEquipamentos' || key === 'gastoTotalEstrutura')
                    ? [...paramsData, ...paramsData]
                    : paramsData;
            } else if (requerDataPura && paramsDataPura.length > 0) {
                queryParams = paramsDataPura;
            }

            db.query(queries[key], queryParams, (err, results) => {
                if (err) {
                    console.error(`⚠️ Erro na query [${key}]:`, err.message);
                    resolve({ key, data: [{ total: 0, valor_total: 0 }] });
                } else {
                    resolve({ key, data: results });
                }
            });
        });
    });

    Promise.all(promises)
        .then(results => {
            const stats = {};
            results.forEach(r => { 
                if (['boletosVencendoHoje', 'boletosAtrasados', 'boletosVencendoSemana'].includes(r.key)) {
                    // Extrai tanto a quantidade quanto a soma em R$
                    stats[r.key] = {
                        total: Number(r.data[0]?.total || 0),
                        valor_total: Number(r.data[0]?.valor_total || 0)
                    };
                } else if ([
                    'gastoInsumosGerais', 
                    'gastoTotalEquipamentos', 
                    'gastoTotalEstrutura', 
                    'valorTotalAlmoxarifado',
                    'totalNotasFiscais',
                    'totalNotasPagas',
                    'totalNotasPendentes',
                    'totalDespesasPrediais',
                    'totalOrcamentosAprovados'
                ].includes(r.key)) {
                    stats[r.key] = Number(r.data[0]?.total || 0);
                } else if (r.key === 'savingCompras') {
                    stats[r.key] = r.data; 
                } else {
                    stats[r.key] = r.data; 
                }
            });
            res.json(stats);
        })
        .catch(err => {
            const finalErr = err || { message: 'Erro desconhecido' };
            console.error("❌ Falha crítica no Promise.all da Dashboard:", finalErr.message);
            res.status(500).json({ error: finalErr.message });
        });
});

// -------------------------------------------------------------------------
// FUNÇÕES AUXILIARES
// -------------------------------------------------------------------------
const enviarTelegram = async (mensagem) => {
    const token = process.env.TELEGRAM_TOKEN;
    const chat_id = process.env.TELEGRAM_CHAT_ID;

    // Espelha automaticamente qualquer alerta do Telegram para os celulares ativos da manutenção
    const textoLimpo = String(mensagem).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    const ehUrgente = /CRÍTICO|URGENTE|LEITO\/SALA BLOQUEADO|LEITO PARADO|RISCO IMINENTE|ATRASADA|VENCIDA/i.test(mensagem);

    enviarPushEquipe({
        titulo: ehUrgente ? '🚨 ALERTA URGENTE • SEC-H' : '🔔 SEC-H • Notificação',
        mensagem: textoLimpo.slice(0, 180),
        url: '/chamados',
        urgente: ehUrgente
    });

    if (!token || !chat_id) {
        console.error("❌ Telegram não configurado no .env");
        return;
    }

    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    try {
        await axios.post(url, { chat_id, text: mensagem, parse_mode: 'HTML' });
        console.log("✅ Notificação enviada ao Telegram");
    } catch (err) {
        console.error("❌ Erro ao enviar Telegram:", err.response?.data?.description || err.message);
    }
};

const enviarPushEquipe = ({ titulo, mensagem, url = '/chamados', urgente = false, tag = 'sech-alerta' }) => {
    if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return;

    // 1. Reativa automaticamente quem definiu folga com prazo já vencido
    db.query(
        "UPDATE push_subscriptions SET modo_folga = 0, folga_ate = NULL WHERE modo_folga = 1 AND folga_ate IS NOT NULL AND folga_ate <= NOW()",
        () => {
            // 2. Busca aparelhos ativos (fora do Modo Folga) da equipe técnica/gestão
            const sql = `
                SELECT ps.id, ps.endpoint, ps.p256dh, ps.auth
                FROM push_subscriptions ps
                INNER JOIN usuarios u ON u.id = ps.usuario_id
                WHERE ps.modo_folga = 0
                  AND LOWER(u.nivel) <> 'usuario'
                  AND (u.ativo = 1 OR u.ativo IS NULL)
            `;

            db.query(sql, (err, subs) => {
                if (err || !subs || subs.length === 0) return;

                const dataPayload = JSON.stringify({
                    titulo,
                    mensagem,
                    url,
                    urgente: Boolean(urgente),
                    tag
                });

                subs.forEach((sub) => {
                    const pushConfig = {
                        endpoint: sub.endpoint,
                        keys: { p256dh: sub.p256dh, auth: sub.auth }
                    };

                    webpush.sendNotification(pushConfig, dataPayload).catch((pushErr) => {
                        if (pushErr.statusCode === 404 || pushErr.statusCode === 410) {
                            db.query("DELETE FROM push_subscriptions WHERE id = ?", [sub.id]);
                        } else {
                            console.error("❌ Erro ao enviar Web Push:", pushErr.message);
                        }
                    });
                });
            });
        }
    );
};

const salvarFotosChamado = (chamadoId, tipo, arquivos, connOuDb = db) => {
    if (!arquivos || arquivos.length === 0) return;
    const values = arquivos.map((arq) => [Number(chamadoId), tipo, `/uploads/${arq.filename}`]);
    connOuDb.query(
        'INSERT INTO chamados_fotos (chamado_id, tipo, url_foto) VALUES ?',
        [values],
        (err) => {
            if (err) console.error(`⚠️ Erro ao gravar chamados_fotos (${tipo}):`, err.message);
        }
    );
};

// -------------------------------------------------------------------------
// ROTAS DE EQUIPAMENTOS
// -------------------------------------------------------------------------
app.get('/api/equipamentos', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const query = `
        WITH RECURSIVE ArvoreSetores AS (
            SELECT id, setor_pai_id, nome, CAST(nome AS CHAR(1000)) AS caminho
            FROM setores
            WHERE setor_pai_id IS NULL OR setor_pai_id = 0

            UNION ALL

            SELECT filho.id, filho.setor_pai_id, filho.nome, CONCAT(pai.caminho, ' > ', filho.nome)
            FROM setores filho
            INNER JOIN ArvoreSetores pai ON filho.setor_pai_id = pai.id
        )
        SELECT 
            e.*, 
            s.nome AS setor_nome,
            COALESCE(a.caminho, s.nome) AS setor_completo
        FROM equipamentos e
        LEFT JOIN setores s ON e.setor_id = s.id
        LEFT JOIN ArvoreSetores a ON e.setor_id = a.id
        ORDER BY e.id DESC
    `;
    db.query(query, (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result || []);
    });
});

app.post('/api/equipamentos', permitirApenas(['admin', 'coordenador']), upload.single('foto_equipamento'), (req, res) => {
    const { 
        nome, modelo, patrimonio, num_serie, fabricante, setor_id, status, 
        tipo_id, periodicidade_preventiva, data_ultima_preventiva, local_estoque_id, valor,
        exige_calibracao, periodicidade_calibracao_meses, data_ultima_calibracao, data_proxima_calibracao, certificado_calibracao_atual
    } = req.body;
    
    const foto_equipamento = req.file ? `/uploads/${req.file.filename}` : null;
    const v_nome = nome && nome.trim() !== "" ? nome : 'Sem Nome';
    const v_modelo = modelo && modelo.trim() !== "" ? modelo : null;
    const v_patrimonio = patrimonio && patrimonio.trim() !== "" ? patrimonio.trim() : null;
    const v_num_serie = num_serie && num_serie.trim() !== "" ? num_serie : null;
    const v_fabricante = fabricante && fabricante.trim() !== "" ? fabricante : null;
    const v_setor_id = setor_id && setor_id !== "" && setor_id !== "null" ? Number(setor_id) : null;
    const v_tipo_id = tipo_id && tipo_id !== "" && tipo_id !== "null" ? Number(tipo_id) : null;
    const v_periodicidade = periodicidade_preventiva ? Number(periodicidade_preventiva) : 0;
    const v_status = status || 'Ativo';
    const v_local_estoque_id = local_estoque_id && local_estoque_id !== "" && local_estoque_id !== "null" ? Number(local_estoque_id) : null;
    const v_valor = valor && valor !== "" ? Number(valor) : 0.00;
    const v_data_preventiva = data_ultima_preventiva && data_ultima_preventiva.trim() !== "" ? data_ultima_preventiva : null;

    // Campos Metrológicos
    const v_exige_calibracao = exige_calibracao === true || exige_calibracao === '1' || exige_calibracao === 1 ? 1 : 0;
    const v_periodo_calib = periodicidade_calibracao_meses ? Number(periodicidade_calibracao_meses) : 12;
    const v_data_ult_calib = data_ultima_calibracao && data_ultima_calibracao.trim() !== "" ? data_ultima_calibracao : null;
    const v_data_prox_calib = data_proxima_calibracao && data_proxima_calibracao.trim() !== "" ? data_proxima_calibracao : null;
    const v_cert_calib = certificado_calibracao_atual && certificado_calibracao_atual.trim() !== "" ? certificado_calibracao_atual.trim() : null;

    const query = `INSERT INTO equipamentos 
        (nome, modelo, patrimonio, num_serie, fabricante, setor_id, status, tipo_id, tipo_equipamento_id, periodicidade_preventiva, data_ultima_preventiva, foto_equipamento, local_estoque_id, valor, exige_calibracao, periodicidade_calibracao_meses, data_ultima_calibracao, data_proxima_calibracao, certificado_calibracao_atual) 
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        
    const values = [
        v_nome, v_modelo, v_patrimonio, v_num_serie, v_fabricante, v_setor_id, v_status, 
        v_tipo_id, v_tipo_id, v_periodicidade, v_data_preventiva, foto_equipamento, 
        v_local_estoque_id, v_valor, v_exige_calibracao, v_periodo_calib, v_data_ult_calib, v_data_prox_calib, v_cert_calib
    ];

    db.query(query, values, (err, result) => {
        if (err) {
            console.error("❌ Erro interno do MySQL no POST de equipamentos:", err.message);
            return res.status(500).json({ error: err.message });
        }
        res.json({ message: "Sucesso!", id: result.insertId });
    });
});

app.put('/api/equipamentos/:id', permitirApenas(['admin', 'coordenador']), upload.single('foto_equipamento'), (req, res) => {
    const { id } = req.params;
    const { 
        nome, modelo, patrimonio, num_serie, fabricante, setor_id, status, 
        tipo_id, periodicidade_preventiva, data_ultima_preventiva, local_estoque_id, valor,
        exige_calibracao, periodicidade_calibracao_meses, data_ultima_calibracao, data_proxima_calibracao, certificado_calibracao_atual
    } = req.body;
    
    const v_nome = nome || 'Sem Nome';
    const v_modelo = modelo && modelo.trim() !== "" ? modelo : null;
    const v_patrimonio = patrimonio && patrimonio.trim() !== "" ? patrimonio.trim() : null;
    const v_num_serie = num_serie && num_serie.trim() !== "" ? num_serie : null;
    const v_fabricante = fabricante && fabricante.trim() !== "" ? fabricante : null;
    const v_setor_id = setor_id && setor_id !== "" && setor_id !== "null" ? Number(setor_id) : null;
    const v_tipo_id = tipo_id && tipo_id !== "" && tipo_id !== "null" ? Number(tipo_id) : null;
    const v_periodicidade = periodicidade_preventiva ? Number(periodicidade_preventiva) : 0;
    const v_status = status || 'Ativo';
    const v_local_estoque_id = local_estoque_id && local_estoque_id !== "" && local_estoque_id !== "null" ? Number(local_estoque_id) : null;
    const v_valor = valor && valor !== "" ? Number(valor) : 0.00;
    const v_data_preventiva = data_ultima_preventiva && data_ultima_preventiva.trim() !== "" ? data_ultima_preventiva : null;

    // Campos Metrológicos
    const v_exige_calibracao = exige_calibracao === true || exige_calibracao === '1' || exige_calibracao === 1 ? 1 : 0;
    const v_periodo_calib = periodicidade_calibracao_meses ? Number(periodicidade_calibracao_meses) : 12;
    const v_data_ult_calib = data_ultima_calibracao && data_ultima_calibracao.trim() !== "" ? data_ultima_calibracao : null;
    const v_data_prox_calib = data_proxima_calibracao && data_proxima_calibracao.trim() !== "" ? data_proxima_calibracao : null;
    const v_cert_calib = certificado_calibracao_atual && certificado_calibracao_atual.trim() !== "" ? certificado_calibracao_atual.trim() : null;

    let query, values;

    if (req.file) {
        const foto_equipamento = `/uploads/${req.file.filename}`;
        query = `UPDATE equipamentos SET 
            nome=?, modelo=?, patrimonio=?, num_serie=?, fabricante=?, setor_id=?, status=?, 
            tipo_id=?, tipo_equipamento_id=?, periodicidade_preventiva=?, data_ultima_preventiva=?, 
            foto_equipamento=?, local_estoque_id=?, valor=?, 
            exige_calibracao=?, periodicidade_calibracao_meses=?, data_ultima_calibracao=?, data_proxima_calibracao=?, certificado_calibracao_atual=? 
            WHERE id=?`;
        values = [
            v_nome, v_modelo, v_patrimonio, v_num_serie, v_fabricante, v_setor_id, v_status, 
            v_tipo_id, v_tipo_id, v_periodicidade, v_data_preventiva, foto_equipamento, 
            v_local_estoque_id, v_valor, v_exige_calibracao, v_periodo_calib, v_data_ult_calib, v_data_prox_calib, v_cert_calib, id
        ];
    } else {
        query = `UPDATE equipamentos SET 
            nome=?, modelo=?, patrimonio=?, num_serie=?, fabricante=?, setor_id=?, status=?, 
            tipo_id=?, tipo_equipamento_id=?, periodicidade_preventiva=?, data_ultima_preventiva=?, 
            local_estoque_id=?, valor=?, 
            exige_calibracao=?, periodicidade_calibracao_meses=?, data_ultima_calibracao=?, data_proxima_calibracao=?, certificado_calibracao_atual=? 
            WHERE id=?`;
        values = [
            v_nome, v_modelo, v_patrimonio, v_num_serie, v_fabricante, v_setor_id, v_status, 
            v_tipo_id, v_tipo_id, v_periodicidade, v_data_preventiva, 
            v_local_estoque_id, v_valor, v_exige_calibracao, v_periodo_calib, v_data_ult_calib, v_data_prox_calib, v_cert_calib, id
        ];
    }

    db.query(query, values, (err) => {
        if (err) {
            console.error("❌ Erro interno do MySQL no PUT de equipamentos:", err.message);
            return res.status(500).json({ error: err.message });
        }
        res.json({ message: "Dados atualizados com sucesso!" });
    });
});

app.delete('/api/equipamentos/:id', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;
    db.query(`DELETE FROM equipamentos WHERE id = ?`, [id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: "Removido com sucesso!" });
    });
});

// -------------------------------------------------------------------------
// ROTAS DE TIPOS DE EQUIPAMENTOS
// -------------------------------------------------------------------------
app.get('/api/tipos_equipamentos', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    db.query(`SELECT id, nome FROM tipos_equipamentos ORDER BY nome ASC`, (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result || []);
    });
});

app.get('/api/types_equipamentos', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    db.query(`SELECT id, nome FROM tipos_equipamentos ORDER BY nome ASC`, (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result || []);
    });
});

app.get('/api/tipos-equipamentos', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    db.query(`SELECT id, nome FROM tipos_equipamentos ORDER BY nome ASC`, (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result || []);
    });
});

app.post('/api/tipos-equipamentos', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { nome } = req.body;

    if (!nome || !nome.trim()) {
        return res.status(400).json({ error: 'O nome do tipo de equipamento é obrigatório.' });
    }

    const query = `INSERT INTO tipos_equipamentos (nome) VALUES (?)`;
    db.query(query, [nome.trim()], (err, result) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.status(201).json({ 
            message: 'Cadastrado com sucesso!', 
            id: result.insertId 
        });
    });
});

// -------------------------------------------------------------------------
// ROTAS DE CHAMADOS / OS (COM ESCOPO DE ESTOQUE DO EQUIPAMENTO)
// -------------------------------------------------------------------------
app.get('/api/chamados', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const query = `
        SELECT 
            c.*,
            DATE_FORMAT(c.data_abertura, '%Y-%m-%dT%H:%i:%s') AS data_abertura, 
            s.nome as setor_nome, 
            e.nome as equip_nome, 
            e.patrimonio as equip_pat,
            e.local_estoque_id as equip_local_estoque_id,
            le.nome as escopo_nome,
            u.nome as solicitante_nome,

            -- 💰 Custo do serviço com prioridade no orçamento aprovado
            COALESCE(
                (
                    SELECT CAST(SUM(oi.valor_unitario) AS DECIMAL(10,2))
                    FROM orcamentos_externos_itens oi
                    INNER JOIN orcamentos_externos o ON oi.orcamento_id = o.id
                    WHERE oi.chamado_id = c.id 
                      AND (o.status = 'Aprovado Financeiro' OR o.status LIKE 'Aprovad%')
                ),
                NULLIF(CAST(c.valor_servico_externo AS DECIMAL(10,2)), 0),
                NULLIF(CAST(c.custo_servico AS DECIMAL(10,2)), 0),
                0.00
            ) AS custo_servico,

            -- ⏱️ Meta SLA com base em Impacto Assistencial e Prioridade
            CASE 
                WHEN c.impacto_assistencial IN ('Risco Iminente à Vida', 'Leito/Sala Bloqueado') THEN 1
                WHEN c.prioridade = 'Urgente' THEN 2
                WHEN c.prioridade = 'Alta' THEN 6
                WHEN c.prioridade = 'Média' THEN 24
                ELSE 48 
            END AS meta_sla_horas,

            TIMESTAMPDIFF(MINUTE, c.data_abertura, IFNULL(c.data_conclusao, NOW())) / 60.0 AS horas_gastas,

            -- 🎯 Status SLA considerando o impacto hospitalar (Minutos)
            CASE 
                WHEN c.status = 'Concluído' THEN
                    CASE 
                        WHEN TIMESTAMPDIFF(MINUTE, c.data_abertura, c.data_conclusao) <= (
                            CASE 
                                WHEN c.impacto_assistencial IN ('Risco Iminente à Vida', 'Leito/Sala Bloqueado') THEN 60
                                WHEN c.prioridade = 'Urgente' THEN 120 
                                WHEN c.prioridade = 'Alta' THEN 360 
                                WHEN c.prioridade = 'Média' THEN 1440 
                                ELSE 2880 
                            END
                        ) THEN 'Dentro do Prazo'
                        ELSE 'Estourou SLA'
                    END
                ELSE
                    CASE 
                        WHEN TIMESTAMPDIFF(MINUTE, c.data_abertura, NOW()) > (
                            CASE 
                                WHEN c.impacto_assistencial IN ('Risco Iminente à Vida', 'Leito/Sala Bloqueado') THEN 60
                                WHEN c.prioridade = 'Urgente' THEN 120 
                                WHEN c.prioridade = 'Alta' THEN 360 
                                WHEN c.prioridade = 'Média' THEN 1440 
                                ELSE 2880 
                            END
                        ) THEN 'SLA Atrasado'
                        ELSE 'No Prazo'
                    END
            END AS status_sla
        FROM chamados c
        LEFT JOIN setores s ON c.setor_id = s.id
        LEFT JOIN equipamentos e ON c.equipamento_id = e.id
        LEFT JOIN locais_estoque le ON e.local_estoque_id = le.id
        LEFT JOIN usuarios u ON COALESCE(c.usuario_abertura_id, c.usuario_id) = u.id
        ORDER BY 
            -- Prioriza na fila o que bloqueia leito ou tem risco à vida
            CASE 
                WHEN c.status != 'Concluído' AND c.impacto_assistencial IN ('Risco Iminente à Vida', 'Leito/Sala Bloqueado') THEN 0
                WHEN c.status = 'Aberto' THEN 1
                WHEN c.status = 'Em Atendimento' THEN 2
                WHEN c.status = 'Concluído' THEN 3
                ELSE 4
            END,
            c.data_abertura DESC`;

    db.query(query, (err, result) => {
        if (err) {
            console.error("❌ Erro no SQL de /api/chamados:", err.message);
            return res.status(500).json({ error: err.message });
        }
        res.json(result || []);
    });
});

app.get('/api/chamados/:id', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const { id } = req.params;

    const queryChamado = `
        SELECT 
            c.*, 
            e.patrimonio, 
            e.num_serie, 
            e.nome as eq_nome, 
            e.modelo, 
            e.fabricante,
            e.local_estoque_id as equip_local_estoque_id,
            le.nome as escopo_nome,
            s.nome as setor_nome,
            sp.nome as setor_pai_nome,
            CASE 
                WHEN sp.nome IS NOT NULL THEN CONCAT(sp.nome, ' > ', s.nome)
                ELSE s.nome 
            END AS setor_completo,

            -- 🏢 Fornecedor
            COALESCE(
                f.nome_fantasia, 
                f.razao_social, 
                (
                    SELECT COALESCE(fo.nome_fantasia, fo.razao_social)
                    FROM orcamentos_externos_itens oi
                    INNER JOIN orcamentos_externos o ON oi.orcamento_id = o.id
                    INNER JOIN fornecedores fo ON o.fornecedor_id = fo.id
                    WHERE oi.chamado_id = c.id 
                      AND (o.status = 'Aprovado Financeiro' OR o.status LIKE 'Aprovad%')
                    ORDER BY o.id DESC LIMIT 1
                )
            ) as empresa_terceirizada,

            u.nome as solicitante_nome,

            -- 🔧 Técnico Responsável Efetivo (garante exibição mesmo se concluído via modo rápido)
            COALESCE(
                NULLIF(c.tecnico_responsavel, ''),
                ut.nome,
                (
                    SELECT h.tecnico_nome 
                    FROM chamados_historico h 
                    WHERE h.chamado_id = c.id 
                      AND h.tecnico_nome IS NOT NULL 
                      AND h.tecnico_nome NOT IN ('Sistema', 'Almoxarifado', 'Sistema / Faturamento')
                    ORDER BY h.id DESC LIMIT 1
                )
            ) AS tecnico_responsavel_efetivo,

            -- 💰 Custo do serviço com prioridade no orçamento aprovado
            COALESCE(
                (
                    SELECT CAST(SUM(oi.valor_unitario) AS DECIMAL(10,2))
                    FROM orcamentos_externos_itens oi
                    INNER JOIN orcamentos_externos o ON oi.orcamento_id = o.id
                    WHERE oi.chamado_id = c.id 
                      AND (o.status = 'Aprovado Financeiro' OR o.status LIKE 'Aprovad%')
                ),
                NULLIF(CAST(c.valor_servico_externo AS DECIMAL(10,2)), 0),
                NULLIF(CAST(c.custo_servico AS DECIMAL(10,2)), 0),
                0.00
            ) AS custo_servico,

            -- 📑 Código do orçamento
            (
                SELECT o.codigo_orcamento
                FROM orcamentos_externos_itens oi
                INNER JOIN orcamentos_externos o ON oi.orcamento_id = o.id
                WHERE oi.chamado_id = c.id 
                  AND (o.status = 'Aprovado Financeiro' OR o.status LIKE 'Aprovad%')
                ORDER BY o.id DESC LIMIT 1
            ) AS orcamento_codigo,

            -- ⏱️ Meta SLA com base em Impacto Assistencial e Prioridade
            CASE 
                WHEN c.impacto_assistencial IN ('Risco Iminente à Vida', 'Leito/Sala Bloqueado') THEN 1
                WHEN c.prioridade = 'Urgente' THEN 2
                WHEN c.prioridade = 'Alta' THEN 6
                WHEN c.prioridade = 'Média' THEN 24
                ELSE 48 
            END AS meta_sla_horas,

            TIMESTAMPDIFF(MINUTE, c.data_abertura, IFNULL(c.data_conclusao, NOW())) / 60.0 AS horas_gastas,

            -- 🎯 Status SLA
            CASE 
                WHEN c.status = 'Concluído' THEN
                    CASE 
                        WHEN TIMESTAMPDIFF(MINUTE, c.data_abertura, c.data_conclusao) <= (
                            CASE 
                                WHEN c.impacto_assistencial IN ('Risco Iminente à Vida', 'Leito/Sala Bloqueado') THEN 60
                                WHEN c.prioridade = 'Urgente' THEN 120 
                                WHEN c.prioridade = 'Alta' THEN 360 
                                WHEN c.prioridade = 'Média' THEN 1440 
                                ELSE 2880 
                            END
                        ) THEN 'Dentro do Prazo'
                        ELSE 'Estourou SLA'
                    END
                ELSE
                    CASE 
                        WHEN TIMESTAMPDIFF(MINUTE, c.data_abertura, NOW()) > (
                            CASE 
                                WHEN c.impacto_assistencial IN ('Risco Iminente à Vida', 'Leito/Sala Bloqueado') THEN 60
                                WHEN c.prioridade = 'Urgente' THEN 120 
                                WHEN c.prioridade = 'Alta' THEN 360 
                                WHEN c.prioridade = 'Média' THEN 1440 
                                ELSE 2880 
                            END
                        ) THEN 'SLA Atrasado'
                        ELSE 'No Prazo'
                    END
            END AS status_sla
        FROM chamados c
        LEFT JOIN equipamentos e ON c.equipamento_id = e.id
        LEFT JOIN locais_estoque le ON e.local_estoque_id = le.id
        LEFT JOIN setores s ON c.setor_id = s.id
        LEFT JOIN setores sp ON s.setor_pai_id = sp.id
        LEFT JOIN fornecedores f ON COALESCE(c.fornecedor_id, c.fornecedor_externo_id) = f.id
        LEFT JOIN usuarios u ON COALESCE(c.usuario_abertura_id, c.usuario_id) = u.id
        LEFT JOIN usuarios ut ON c.tecnico_id = ut.id
        WHERE c.id = ?
    `;

    db.query(queryChamado, [id], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        if (results.length === 0) return res.status(404).json({ message: "Chamado não encontrado" });

        const chamado = results[0];
        const queryHist = `SELECT * FROM chamados_historico WHERE chamado_id = ? ORDER BY data_registro DESC`;
        db.query(queryHist, [id], (errLogs, logs) => {
            if (errLogs) return res.status(500).json({ error: errLogs.message });
            chamado.historico = logs || [];
            
            const queryItens = `
                SELECT ci.item_id, ci.quantidade, ci.valor_unitario_na_epoca AS valor_unitario, ie.nome 
                FROM chamados_itens ci
                JOIN itens_estoque ie ON ci.item_id = ie.id
                WHERE ci.chamado_id = ?
            `;
            db.query(queryItens, [id], (errItens, items) => {
                if (errItens) return res.status(500).json({ error: errItens.message });
                chamado.itens_vinculados = items || [];

                // 🧾 Notas Fiscais vinculadas diretamente ao chamado ou via solicitação de compra
                const queryNotas = `
                    SELECT DISTINCT
                        nf.id,
                        nf.numero_nf,
                        nf.serie,
                        nf.valor_total,
                        nf.status,
                        nf.data_emissao,
                        nf.url_danfe,
                        nf.url_xml,
                        f.nome_fantasia AS fornecedor_nome
                    FROM notas_fiscais nf
                    LEFT JOIN fornecedores f ON nf.fornecedor_id = f.id
                    LEFT JOIN solicitacoes_compra sc ON sc.nota_fiscal_id = nf.id
                    WHERE nf.chamado_id = ? OR sc.chamado_id = ?
                    ORDER BY nf.data_emissao DESC
                `;
                db.query(queryNotas, [id, id], (errNotas, notasVinculadas) => {
                    if (errNotas) {
                        console.error("⚠️ Alerta ao buscar notas vinculadas ao chamado:", errNotas.message);
                        chamado.notas_fiscais = [];
                    } else {
                        chamado.notas_fiscais = notasVinculadas || [];
                    }

                    // 📷 Múltiplas fotos de abertura e conclusão
                    db.query(
                        'SELECT id, tipo, url_foto, data_upload FROM chamados_fotos WHERE chamado_id = ? ORDER BY id ASC',
                        [id],
                        (errFotos, fotosRows) => {
                            const listaFotos = (!errFotos && Array.isArray(fotosRows)) ? fotosRows : [];
                            chamado.fotos_abertura = listaFotos.filter(f => f.tipo === 'abertura');
                            chamado.fotos_conclusao = listaFotos.filter(f => f.tipo === 'conclusao');

                            // 📋 Prints/Imagens colados nos registros do histórico (Ctrl + V)
                            db.query(
                                'SELECT historico_id, url_foto FROM chamados_historico_fotos WHERE chamado_id = ? ORDER BY id ASC',
                                [id],
                                (errHistFotos, histFotosRows) => {
                                    const mapaFotosHist = {};
                                    if (!errHistFotos && Array.isArray(histFotosRows)) {
                                        histFotosRows.forEach((row) => {
                                            if (!mapaFotosHist[row.historico_id]) {
                                                mapaFotosHist[row.historico_id] = [];
                                            }
                                            mapaFotosHist[row.historico_id].push(row.url_foto);
                                        });
                                    }

                                    chamado.historico = (chamado.historico || []).map((h) => ({
                                        ...h,
                                        fotos: mapaFotosHist[h.id] || []
                                    }));

                                    res.json(chamado);
                                }
                            );
                        }
                    );
                });
            });
        });
    });
});

app.post(
    '/api/chamados',
    permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']),
    upload.fields([
        { name: 'foto', maxCount: 1 },
        { name: 'fotos', maxCount: 10 }
    ]),
    (req, res) => {
        const { 
            setor_id, equipamento_id, titulo, descricao_problema, 
            prioridade, category, categoria, tipo_manutencao, data_abertura,
            impacto_assistencial, leito_sala_afetada
        } = req.body;
        
        const usuario_id = req.headers['x-usuario-id'] || req.body.usuario_id || null;
        const arquivosAbertura = [
            ...(req.files?.foto || []),
            ...(req.files?.fotos || [])
        ];
        const foto_abertura = arquivosAbertura.length > 0 ? `/uploads/${arquivosAbertura[0].filename}` : null;
        const categoryFinal = categoria || category || 'Manutenção';

        const v_setor_id = setor_id && setor_id !== "" && setor_id !== "null" && setor_id !== "undefined" ? Number(setor_id) : null;
        const v_equipamento_id = equipamento_id && equipamento_id !== "" && equipamento_id !== "null" && equipamento_id !== "undefined" ? Number(equipamento_id) : null;
        const v_usuario_id = usuario_id && usuario_id !== "" && usuario_id !== "null" && usuario_id !== "undefined" ? Number(usuario_id) : null;
        
        const v_impacto = impacto_assistencial || 'Sem Impacto Direto';
        const v_local_afetado = leito_sala_afetada && leito_sala_afetada.trim() !== '' ? leito_sala_afetada.trim() : null;

        const query = `
            INSERT INTO chamados 
            (setor_id, equipamento_id, usuario_abertura_id, titulo, descricao_problema, prioridade, impacto_assistencial, leito_sala_afetada, categoria, tipo_manutencao, foto_abertura, status, data_abertura) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Aberto', IFNULL(?, NOW()))
        `;
        const values = [
            v_setor_id, 
            v_equipamento_id, 
            v_usuario_id, 
            titulo, 
            descricao_problema, 
            prioridade || 'Média', 
            v_impacto,
            v_local_afetado,
            categoryFinal, 
            tipo_manutencao || 'Corretiva', 
            foto_abertura,
            data_abertura && data_abertura.trim() !== "" ? data_abertura : null
        ];

        db.query(query, values, (err, result) => {
            if (err) {
                console.error("❌ Erro ao abrir chamado:", err.message);
                return res.status(500).json({ error: err.message });
            }

            const novaOsId = result.insertId;
            salvarFotosChamado(novaOsId, 'abertura', arquivosAbertura);

            // Notificação Telegram com Destaque de Impacto Hospitalar
            const queryDadosTelegram = `
                SELECT c.id, c.titulo, c.impacto_assistencial, c.leito_sala_afetada,
                       DATE_FORMAT(c.data_abertura, '%d/%m/%Y às %H:%i') as hora_formatada, 
                       s.nome as setor_nome, e.nome as equip_nome, e.patrimonio as equip_pat
                FROM chamados c
                LEFT JOIN setores s ON c.setor_id = s.id
                LEFT JOIN equipamentos e ON c.equipamento_id = e.id
                WHERE c.id = ?
            `;

            db.query(queryDadosTelegram, [novaOsId], (errTelegram, resultsTelegram) => {
                if (!errTelegram && resultsTelegram.length > 0) {
                    const dados = resultsTelegram[0];
                    const ativoInfo = dados.equip_nome 
                        ? `${dados.equip_nome} (PAT: ${dados.equip_pat || 'S/P'})` 
                        : 'Nenhum ativo vinculado';

                    const ehCritico = dados.impacto_assistencial === 'Leito/Sala Bloqueado' || dados.impacto_assistencial === 'Risco Iminente à Vida';

                    let textoTelegram = '';
                    if (ehCritico) {
                        textoTelegram += `🚨🚨 <b>ALERTA ASSISTENCIAL CRÍTICO</b> 🚨🚨\n`;
                        textoTelegram += `⚠️ <b>IMPACTO:</b> ${dados.impacto_assistencial.toUpperCase()}\n`;
                        if (dados.leito_sala_afetada) {
                            textoTelegram += `🏥 <b>LEITO / SALA AFETADA:</b> ${dados.leito_sala_afetada}\n`;
                        }
                        textoTelegram += `\n`;
                    } else {
                        textoTelegram += `🔔 <b>NOVA ORDEM DE SERVIÇO</b> 🔔\n\n`;
                    }

                    textoTelegram += 
                        `🎫 <b>Número da OS:</b> #${dados.id}\n` +
                        `📍 <b>Setor:</b> ${dados.setor_nome || 'Não Informado'}\n` +
                        `⚙️ <b>Ativo:</b> ${ativoInfo}\n` +
                        `📝 <b>Assunto:</b> ${dados.titulo}\n` +
                        `⏰ <b>Hora de Abertura:</b> ${dados.hora_formatada || 'Agora'}`;

                    enviarTelegram(textoTelegram);
                } else {
                    enviarTelegram(`🚨 <b>NOVA OS #${novaOsId}</b>\n📝 <b>Assunto:</b> ${titulo}`);
                }
            });

            res.status(201).json({ message: "Chamado aberto com sucesso!", id: novaOsId });
        });
    }
);

app.put(
    '/api/chamados/:id/atualizar',
    permitirApenas(['admin', 'coordenador', 'tecnico']),
    upload.fields([
        { name: 'foto_conclusao', maxCount: 1 },
        { name: 'fotos_conclusao', maxCount: 10 },
        { name: 'prints_historico', maxCount: 10 }
    ]),
    (req, res) => {
        const { id } = req.params;
        const { 
            status, 
            tipo_atendimento, 
            descricao_solucao, 
            fornecedor_id, 
            nf_referencia, 
            custo_servico, 
            tecnico_responsavel, 
            tecnico_id,
            setor_destino_reserva_id // 📍 Setor de estoque reserva (ex: #129 ou #233)
        } = req.body;
        
        const arquivosConclusao = [
            ...(req.files?.foto_conclusao || []),
            ...(req.files?.fotos_conclusao || [])
        ];
        const printsHistorico = req.files?.prints_historico || [];
        const foto_conclusao = arquivosConclusao.length > 0 ? `/uploads/${arquivosConclusao[0].filename}` : null;
        const tecnico_nome = tecnico_responsavel || "Técnico do Sistema";
        const v_tecnico_id = tecnico_id && tecnico_id !== "" ? Number(tecnico_id) : null;
        const ehConclusao = status === 'Concluído';

        db.beginTransaction((err, conn) => {
            if (err) return res.status(500).json({ error: err.message });

            // 1. Busca dados do chamado para verificar o equipamento vinculado e a situação de manutenção externa
            conn.query("SELECT id, equipamento_id, em_manutencao_externa FROM chamados WHERE id = ?", [id], (errCh, resCh) => {
                if (errCh || resCh.length === 0) {
                    return conn.rollback(() => {
                        conn.release();
                        res.status(404).json({ error: "Chamado não encontrado." });
                    });
                }

                const equipamentoId = resCh[0].equipamento_id;
                const estavaEmExterna = Number(resCh[0].em_manutencao_externa) === 1;

                // 2. Atualiza a OS: zera em_manutencao_externa caso esteja sendo concluída
                const queryUpdate = `
                    UPDATE chamados
                    SET status = ?, 
                        tipo_atendimento = ?, 
                        tecnico_responsavel = ?, 
                        tecnico_id = ?, 
                        fornecedor_id = COALESCE(?, fornecedor_id), 
                        nf_referencia = COALESCE(?, nf_referencia), 
                        custo_servico = CASE WHEN ? > 0 THEN ? ELSE custo_servico END,
                        foto_conclusao = COALESCE(?, foto_conclusao),
                        em_manutencao_externa = CASE WHEN ? = 'Concluído' THEN 0 ELSE em_manutencao_externa END,
                        data_conclusao = CASE WHEN ? = 'Concluído' THEN IFNULL(data_conclusao, NOW()) ELSE NULL END
                    WHERE id = ?
                `;
                const valuesUpdate = [
                    status, 
                    tipo_atendimento, 
                    tecnico_nome, 
                    v_tecnico_id, 
                    fornecedor_id || null, 
                    nf_referencia || null, 
                    Number(custo_servico || 0),
                    Number(custo_servico || 0),
                    foto_conclusao, 
                    status, 
                    status, 
                    id
                ];

                conn.query(queryUpdate, valuesUpdate, (errUpdate) => {
                    if (errUpdate) {
                        return conn.rollback(() => {
                            conn.release();
                            res.status(500).json({ error: errUpdate.message });
                        });
                    }

                    if (arquivosConclusao.length > 0) {
                        salvarFotosChamado(id, 'conclusao', arquivosConclusao, conn);
                    }

                    // 3. Atualização do equipamento vinculado
                    const atualizarEquipamento = (ehConclusao && equipamentoId) ?
                        new Promise((resolve, reject) => {
                            if (estavaEmExterna) {
                                // Se estava em externa, volta como 'Reserva'
                                // Se informou o setor de destino (ex: 129 ou 233), atualiza; se não, mantém o setor_id atual
                                const setorDestino = setor_destino_reserva_id && setor_destino_reserva_id !== "" 
                                    ? Number(setor_destino_reserva_id) 
                                    : null;

                                const sqlEquip = setorDestino
                                    ? "UPDATE equipamentos SET status = 'Reserva', setor_id = ? WHERE id = ?"
                                    : "UPDATE equipamentos SET status = 'Reserva' WHERE id = ?";
                                
                                const paramsEquip = setorDestino 
                                    ? [setorDestino, equipamentoId] 
                                    : [equipamentoId];

                                conn.query(sqlEquip, paramsEquip, (errEq) => {
                                    if (errEq) return reject(errEq);
                                    resolve();
                                });
                            } else {
                                // Atendimento interno comum sem troca externa
                                conn.query("UPDATE equipamentos SET status = 'Ativo' WHERE id = ?", [equipamentoId], (errEq) => {
                                    if (errEq) return reject(errEq);
                                    resolve();
                                });
                            }
                        }) : Promise.resolve();

                    atualizarEquipamento.then(() => {
                        const finalizarCommit = () => {
                            conn.commit((errCommit) => {
                                if (errCommit) {
                                    return conn.rollback(() => {
                                        conn.release();
                                        res.status(500).json({ error: errCommit.message });
                                    });
                                }
                                conn.release();
                                res.json({ message: "Chamado e cronologia atualizados com sucesso!", foto_conclusao });
                            });
                        };

                        // 4. Grava no histórico do chamado (mesmo se só houver prints colados)
                        const temTexto = descricao_solucao && descricao_solucao.trim() !== "";
                        const temPrints = printsHistorico.length > 0;

                        if (temTexto || temPrints) {
                            const textoFinalHist = temTexto ? descricao_solucao : "Evidências / prints anexados ao atendimento.";
                            const queryHist = `
                                INSERT INTO chamados_historico (chamado_id, tecnico_nome, texto_historico, status_momento, data_registro) 
                                VALUES (?, ?, ?, ?, NOW())
                            `;
                            conn.query(queryHist, [id, tecnico_nome, textoFinalHist, status], (errHist, resHist) => {
                                if (errHist) {
                                    return conn.rollback(() => {
                                        conn.release();
                                        res.status(500).json({ error: errHist.message });
                                    });
                                }

                                if (temPrints) {
                                    const historicoId = resHist.insertId;
                                    const valuesPrints = printsHistorico.map((arq) => [
                                        historicoId,
                                        Number(id),
                                        `/uploads/${arq.filename}`
                                    ]);
                                    conn.query(
                                        'INSERT INTO chamados_historico_fotos (historico_id, chamado_id, url_foto) VALUES ?',
                                        [valuesPrints],
                                        (errPrints) => {
                                            if (errPrints) {
                                                return conn.rollback(() => {
                                                    conn.release();
                                                    res.status(500).json({ error: errPrints.message });
                                                });
                                            }
                                            finalizarCommit();
                                        }
                                    );
                                } else {
                                    finalizarCommit();
                                }
                            });
                        } else {
                            finalizarCommit();
                        }
                    }).catch(errEqCatch => {
                        conn.rollback(() => {
                            conn.release();
                            res.status(500).json({ error: errEqCatch.message });
                        });
                    });
                });
            });
        });
    }
);

// ✍️ ASSINATURA DIGITAL NA IMPRESSÃO DA OS
app.patch('/api/chamados/:id/assinar', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const { id } = req.params;
    const { tipo, assinaturaBase64, nome } = req.body;

    if (!['tecnico', 'setor'].includes(tipo) || !assinaturaBase64 || !nome) {
        return res.status(400).json({ error: "Dados de assinatura incompletos." });
    }

    const colAssinatura = tipo === 'tecnico' ? 'assinatura_tecnico' : 'assinatura_setor';
    const colNome = tipo === 'tecnico' ? 'nome_tecnico' : 'nome_setor';

    const sql = `UPDATE chamados SET ${colAssinatura} = ?, ${colNome} = ? WHERE id = ?`;
    db.query(sql, [assinaturaBase64, nome.trim(), id], (err) => {
        if (err) return res.status(500).json({ error: err.message });

        const papel = tipo === 'tecnico' ? 'Técnico Executor' : 'Responsável pelo Setor';
        const logHist = `[✍️ ASSINATURA DIGITAL] Assinado por ${nome.trim()} (${papel}).`;
        db.query(
            `INSERT INTO chamados_historico (chamado_id, tecnico_nome, texto_historico, status_momento, data_registro) VALUES (?, ?, ?, 'Concluído', NOW())`,
            [id, nome.trim(), logHist]
        );

        res.json({ message: "Assinatura salva com sucesso!" });
    });
});

// =========================================================================
// ⚡ MODO PLANTÃO: ATENDER E CONCLUIR POR VOZ/TOQUE
// =========================================================================

// 1. ATENDER COM 1 CLIQUE (Move para Em Atendimento e grava log)
app.put('/api/chamados/:id/status', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { id } = req.params;
    const { status, tecnico_responsavel } = req.body;

    const tecnicoNome = tecnico_responsavel || 'Plantonista Manutenção';
    const novoStatus = status || 'Em Atendimento';

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        const qUpdate = `
            UPDATE chamados 
            SET status = ?, 
                tecnico_responsavel = COALESCE(?, tecnico_responsavel)
            WHERE id = ?
        `;

        conn.query(qUpdate, [novoStatus, tecnicoNome, id], (errUp) => {
            if (errUp) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });

            const logTexto = `[⚡ ATENDIMENTO INICIADO] O plantonista ${tecnicoNome} assumiu a ordem de serviço.`;
            const qHist = `
                INSERT INTO chamados_historico (chamado_id, tecnico_nome, texto_historico, status_momento, data_registro)
                VALUES (?, ?, ?, ?, NOW())
            `;

            conn.query(qHist, [id, tecnicoNome, logTexto, novoStatus], (errHist) => {
                if (errHist) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHist.message }); });

                conn.commit((errCommit) => {
                    if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                    conn.release();
                    res.json({ message: "Atendimento iniciado com sucesso!", status: novoStatus });
                });
            });
        });
    });
});

// 2. CONCLUIR COM VOZ/PARECER (Finaliza o chamado e grava parecer no histórico)
app.put('/api/chamados/:id/concluir', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { id } = req.params;
    const { parecer_tecnico, tecnico_responsavel } = req.body;

    const tecnicoNome = tecnico_responsavel || 'Plantonista Manutenção';
    const parecer = parecer_tecnico && parecer_tecnico.trim() !== '' 
        ? parecer_tecnico.trim() 
        : 'Serviço concluído pelo plantonista da manutenção.';

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        const qUpdate = `
            UPDATE chamados 
            SET status = 'Concluído',
                data_conclusao = IFNULL(data_conclusao, NOW())
            WHERE id = ?
        `;

        conn.query(qUpdate, [id], (errUp) => {
            if (errUp) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });

            const qHist = `
                INSERT INTO chamados_historico (chamado_id, tecnico_nome, texto_historico, status_momento, data_registro)
                VALUES (?, ?, ?, 'Concluído', NOW())
            `;

            conn.query(qHist, [id, tecnicoNome, parecer], (errHist) => {
                if (errHist) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHist.message }); });

                conn.commit((errCommit) => {
                    if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                    conn.release();
                    res.json({ message: "Chamado concluído com sucesso!" });
                });
            });
        });
    });
});

app.post('/api/chamados/:id/itens', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { id } = req.params;
    const { item_id, quantidade } = req.body;

    const qtd = Number(quantidade);
    const idItem = Number(item_id);

    if (!idItem || !qtd || qtd <= 0) {
        return res.status(400).json({ error: "Item e quantidade válida são obrigatórios." });
    }

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        // 1. Busca quantidade e valor unitário com bloqueio de linha
        const sqlItem = `SELECT valor_unitario, quantidade FROM itens_estoque WHERE id = ? FOR UPDATE`;
        conn.query(sqlItem, [idItem], (errItem, rowsItem) => {
            if (errItem) {
                return conn.rollback(() => {
                    conn.release();
                    res.status(500).json({ error: errItem.message });
                });
            }

            if (rowsItem.length === 0) {
                return conn.rollback(() => {
                    conn.release();
                    res.status(404).json({ error: "Item de estoque não encontrado." });
                });
            }

            const itemEstoque = rowsItem[0];

            // Validação de saldo disponível
            if (itemEstoque.quantidade < qtd) {
                return conn.rollback(() => {
                    conn.release();
                    res.status(400).json({ error: "Quantidade insuficiente em estoque." });
                });
            }

            const valorUnitario = itemEstoque.valor_unitario || 0;

            // 2. Insere o item na tabela chamados_itens
            const sqlInsert = `
                INSERT INTO chamados_itens (chamado_id, item_id, quantidade, valor_unitario_na_epoca, data_uso) 
                VALUES (?, ?, ?, ?, NOW())
            `;
            conn.query(sqlInsert, [id, idItem, qtd, valorUnitario], (errInsert) => {
                if (errInsert) {
                    return conn.rollback(() => {
                        conn.release();
                        res.status(500).json({ error: errInsert.message });
                    });
                }

                // 3. Debita a quantidade da tabela itens_estoque
                const sqlUpdateEstoque = `UPDATE itens_estoque SET quantidade = quantidade - ? WHERE id = ?`;
                conn.query(sqlUpdateEstoque, [qtd, idItem], (errStock) => {
                    if (errStock) {
                        return conn.rollback(() => {
                            conn.release();
                            res.status(500).json({ error: errStock.message });
                        });
                    }

                    conn.commit((errCommit) => {
                        if (errCommit) {
                            return conn.rollback(() => {
                                conn.release();
                                res.status(500).json({ error: errCommit.message });
                            });
                        }
                        conn.release();
                        res.status(201).json({ message: "Item adicionado e debitado com sucesso!" });
                    });
                });
            });
        });
    });
});

// -------------------------------------------------------------------------
// ATUALIZAR QUANTIDADE DO ITEM NA OS (COM AJUSTE AUTOMÁTICO DE ESTOQUE)
// -------------------------------------------------------------------------
app.put('/api/chamados/:chamadoId/itens/:itemId', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { chamadoId, itemId } = req.params;
    const { quantidade } = req.body;

    const novaQtd = Number(quantidade);
    const idItem = Number(itemId);
    const idChamado = Number(chamadoId);

    if (!novaQtd || novaQtd <= 0) {
        return res.status(400).json({ error: "A quantidade deve ser superior a zero." });
    }

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        // 1. Busca o registo atual na OS
        const sqlBuscaAtual = `SELECT quantidade FROM chamados_itens WHERE chamado_id = ? AND item_id = ? FOR UPDATE`;
        conn.query(sqlBuscaAtual, [idChamado, idItem], (errAtual, rowsAtual) => {
            if (errAtual || rowsAtual.length === 0) {
                return conn.rollback(() => {
                    conn.release();
                    res.status(404).json({ error: "Registo do insumo não encontrado nesta OS." });
                });
            }

            const qtdAnterior = Number(rowsAtual[0].quantidade);
            const delta = novaQtd - qtdAnterior; // Positivo = retirou mais; Negativo = devolve

            // 2. Bloqueia e valida o item no estoque
            const sqlEstoque = `SELECT quantidade FROM itens_estoque WHERE id = ? FOR UPDATE`;
            conn.query(sqlEstoque, [idItem], (errEstoque, rowsEstoque) => {
                if (errEstoque || rowsEstoque.length === 0) {
                    return conn.rollback(() => {
                        conn.release();
                        res.status(404).json({ error: "Item de estoque não encontrado." });
                    });
                }

                const estoqueAtual = Number(rowsEstoque[0].quantidade);

                if (delta > 0 && estoqueAtual < delta) {
                    return conn.rollback(() => {
                        conn.release();
                        res.status(400).json({ error: `Saldo insuficiente em estoque. Disponível: ${estoqueAtual}` });
                    });
                }

                // 3. Atualiza a tabela chamados_itens
                const sqlUpdateItem = `UPDATE chamados_itens SET quantidade = ? WHERE chamado_id = ? AND item_id = ?`;
                conn.query(sqlUpdateItem, [novaQtd, idChamado, idItem], (errUpItem) => {
                    if (errUpItem) {
                        return conn.rollback(() => {
                            conn.release();
                            res.status(500).json({ error: errUpItem.message });
                        });
                    }

                    // 4. Compensa a diferença no estoque
                    const sqlUpEstoque = `UPDATE itens_estoque SET quantidade = quantidade - ? WHERE id = ?`;
                    conn.query(sqlUpEstoque, [delta, idItem], (errUpEstoque) => {
                        if (errUpEstoque) {
                            return conn.rollback(() => {
                                conn.release();
                                res.status(500).json({ error: errUpEstoque.message });
                            });
                        }

                        conn.commit((errCommit) => {
                            if (errCommit) {
                                return conn.rollback(() => {
                                    conn.release();
                                    res.status(500).json({ error: errCommit.message });
                                });
                            }
                            conn.release();
                            res.json({ message: "Quantidade atualizada e estoque compensado com sucesso!" });
                        });
                    });
                });
            });
        });
    });
});

// -------------------------------------------------------------------------
// REMOVER ITEM DA OS (COM DEVOLUÇÃO INTEGRAL AO ESTOQUE)
// -------------------------------------------------------------------------
app.delete('/api/chamados/:chamadoId/itens/:itemId', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { chamadoId, itemId } = req.params;

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        const sqlBusca = `SELECT quantidade FROM chamados_itens WHERE chamado_id = ? AND item_id = ? FOR UPDATE`;
        conn.query(sqlBusca, [chamadoId, itemId], (errBusca, rows) => {
            if (errBusca || rows.length === 0) {
                return conn.rollback(() => {
                    conn.release();
                    res.status(404).json({ error: "Item não encontrado nesta OS." });
                });
            }

            const qtd = Number(rows[0].quantidade);

            // Devolve tudo ao estoque
            const sqlDevolver = `UPDATE itens_estoque SET quantidade = quantidade + ? WHERE id = ?`;
            conn.query(sqlDevolver, [qtd, itemId], (errDevolucao) => {
                if (errDevolucao) {
                    return conn.rollback(() => {
                        conn.release();
                        res.status(500).json({ error: errDevolucao.message });
                    });
                }

                // Remove do chamado
                const sqlDelete = `DELETE FROM chamados_itens WHERE chamado_id = ? AND item_id = ?`;
                conn.query(sqlDelete, [chamadoId, itemId], (errDel) => {
                    if (errDel) {
                        return conn.rollback(() => {
                            conn.release();
                            res.status(500).json({ error: errDel.message });
                        });
                    }

                    conn.commit((errCommit) => {
                        if (errCommit) {
                            return conn.rollback(() => {
                                conn.release();
                                res.status(500).json({ error: errCommit.message });
                            });
                        }
                        conn.release();
                        res.json({ message: "Item removido e devolvido ao estoque com sucesso!" });
                    });
                });
            });
        });
    });
});

// -------------------------------------------------------------------------
// REMOVER ITEM DA OS (DEVOLUÇÃO TOTAL AO ESTOQUE)
// -------------------------------------------------------------------------
app.delete('/api/chamados/:chamadoId/itens/:itemId', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { chamadoId, itemId } = req.params;

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        const sqlBusca = `SELECT quantidade FROM chamados_itens WHERE chamado_id = ? AND item_id = ? FOR UPDATE`;
        conn.query(sqlBusca, [chamadoId, itemId], (errBusca, rows) => {
            if (errBusca || rows.length === 0) {
                return conn.rollback(() => {
                    conn.release();
                    res.status(404).json({ error: "Item não encontrado nesta OS." });
                });
            }

            const qtd = Number(rows[0].quantidade);

            // Devolve tudo ao estoque
            const sqlDevolver = `UPDATE itens_estoque SET quantidade = quantidade + ? WHERE id = ?`;
            conn.query(sqlDevolver, [qtd, itemId], (errDevolucao) => {
                if (errDevolucao) {
                    return conn.rollback(() => {
                        conn.release();
                        res.status(500).json({ error: errDevolucao.message });
                    });
                }

                // Remove do chamado
                const sqlDelete = `DELETE FROM chamados_itens WHERE chamado_id = ? AND item_id = ?`;
                conn.query(sqlDelete, [chamadoId, itemId], (errDel) => {
                    if (errDel) {
                        return conn.rollback(() => {
                            conn.release();
                            res.status(500).json({ error: errDel.message });
                        });
                    }

                    conn.commit((errCommit) => {
                        if (errCommit) {
                            return conn.rollback(() => {
                                conn.release();
                                res.status(500).json({ error: errCommit.message });
                            });
                        }
                        conn.release();
                        res.json({ message: "Item removido e devolvido ao estoque com sucesso!" });
                    });
                });
            });
        });
    });
});

// -------------------------------------------------------------------------
// ROTAS DE PREVENTIVAS & PRONTUÁRIO (REFATORADO)
// -------------------------------------------------------------------------
app.get('/api/preventivas', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const query = `
        SELECT 
            e.id, 
            e.nome, 
            e.patrimonio, 
            e.setor_id, 
            s.nome AS setor_nome,
            sp.nome AS setor_pai_nome,
            CASE 
                WHEN sp.nome IS NOT NULL AND sp.nome != '' THEN CONCAT(sp.nome, ' > ', s.nome)
                ELSE s.nome 
            END AS setor_completo,
            e.data_ultima_preventiva, 
            e.periodicidade_preventiva,
            IFNULL(t.nome, 'Aparelho') AS tipo_nome,
            e.tipo_id,
            DATE_ADD(COALESCE(e.data_ultima_preventiva, CURDATE()), INTERVAL e.periodicidade_preventiva DAY) AS data_vencimento,
            DATEDIFF(DATE_ADD(COALESCE(e.data_ultima_preventiva, CURDATE()), INTERVAL e.periodicidade_preventiva DAY), CURDATE()) AS dias_restantes
        FROM equipamentos e
        LEFT JOIN setores s ON e.setor_id = s.id
        LEFT JOIN setores sp ON s.setor_pai_id = sp.id
        LEFT JOIN tipos_equipamentos t ON e.tipo_id = t.id
        WHERE e.status IN ('Ativo', 'Em Manutenção', 'Inoperante', 'Reserva')
          AND e.periodicidade_preventiva > 0
        ORDER BY dias_restantes ASC
    `;

    db.query(query, (err, result) => {
        if (err) {
            console.error("❌ Erro fatal na query de preventivas:", err.message);
            return res.status(500).json({ error: err.message });
        }
        res.json(result || []);
    });
});

app.post('/api/preventivas/baixa', permitirApenas(['admin', 'coordenador', 'tecnico']), uploadDocumento.single('arquivo'), (req, res) => {
    const { equipamento_id, relatorio_tecnico, tecnico_nome } = req.body;
    const equipId = Number(equipamento_id);

    if (!equipId || isNaN(equipId)) {
        return res.status(400).json({ error: "ID do equipamento inválido para baixa de preventiva." });
    }

    const url_anexo = req.file ? `/uploads/${req.file.filename}` : null;
    const relatorioLimpo = (relatorio_tecnico || '').trim() || 'Preventiva realizada sem observações adicionais.';
    const tecnico = (tecnico_nome || '').trim() || 'Técnico';

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });
        
        conn.query(
            "UPDATE equipamentos SET data_ultima_preventiva = CURDATE() WHERE id = ?",
            [equipId],
            (errUp, resultUp) => {
                if (errUp) {
                    return conn.rollback(() => {
                        conn.release();
                        res.status(500).json({ error: errUp.message });
                    });
                }

                if (resultUp.affectedRows === 0) {
                    return conn.rollback(() => {
                        conn.release();
                        res.status(404).json({ error: "Equipamento não encontrado." });
                    });
                }
                
                const historicoTexto = `[ID EQUIP: ${equipId}] RELATÓRIO DE PREVENTIVA: ${relatorioLimpo}`;
                const queryHist = `
                    INSERT INTO chamados_historico 
                    (chamado_id, tecnico_nome, texto_historico, status_momento, arquivo_url, data_registro) 
                    VALUES (NULL, ?, ?, 'Preventiva Realizada', ?, NOW())
                `;
                
                conn.query(queryHist, [tecnico, historicoTexto, url_anexo], (errHist) => {
                    if (errHist) {
                        return conn.rollback(() => {
                            conn.release();
                            res.status(500).json({ error: errHist.message });
                        });
                    }
                    
                    conn.commit((errCommit) => {
                        if (errCommit) {
                            return conn.rollback(() => {
                                conn.release();
                                res.status(500).json({ error: errCommit.message });
                            });
                        }
                        conn.release();
                        res.json({ message: "Baixa de preventiva registrada com sucesso!" });
                    });
                });
            }
        );
    });
});

app.get('/api/equipamentos/:id/prontuario', (req, res) => {
    const param = req.params.id;

    // Busca híbrida: prioriza e.id caso haja conflito numérico com e.patrimonio
    const queryEquip = `
        SELECT 
            e.*, 
            s.nome AS setor_nome,
            (
                COALESCE(e.valor, 0.00) +
                COALESCE((
                    SELECT SUM(c.custo_servico) 
                    FROM chamados c 
                    WHERE c.equipamento_id = e.id 
                      AND c.status NOT IN ('Cancelado')
                ), 0.00) +
                COALESCE((
                    SELECT SUM(ci.quantidade * ci.valor_unitario_na_epoca)
                    FROM chamados_itens ci
                    INNER JOIN chamados ch ON ci.chamado_id = ch.id
                    WHERE ch.equipamento_id = e.id 
                      AND ch.status NOT IN ('Cancelado')
                ), 0.00) +
                COALESCE((
                    SELECT SUM(oi.valor_unitario)
                    FROM orcamentos_externos_itens oi
                    INNER JOIN orcamentos_externos o ON oi.orcamento_id = o.id
                    WHERE oi.equipamento_id = e.id 
                      AND oi.chamado_id IS NULL
                      AND o.status = 'Aprovado Financeiro'
                ), 0.00)
            ) AS custo_total_acumulado,
            (
                SELECT COUNT(*) 
                FROM chamados c 
                WHERE c.equipamento_id = e.id
            ) AS total_chamados,
            (
                (
                    SELECT COUNT(*) 
                    FROM manutencoes_planejadas mp 
                    WHERE mp.equipamento_id = e.id 
                      AND mp.status = 'Concluído'
                ) + (
                    SELECT COUNT(*) 
                    FROM chamados_historico ch 
                    WHERE ch.texto_historico LIKE CONCAT('%[ID EQUIP: ', e.id, ']%')
                      AND ch.status_momento = 'Preventiva Realizada'
                )
            ) AS total_preventivas
        FROM equipamentos e 
        LEFT JOIN setores s ON e.setor_id = s.id 
        WHERE e.id = ? OR e.patrimonio = ?
        ORDER BY CASE WHEN e.id = ? THEN 0 ELSE 1 END ASC
        LIMIT 1
    `;

    db.query(queryEquip, [param, param, param], (errEquip, rowsEquip) => {
        if (errEquip) {
            console.error("❌ Erro ao buscar equipamento no prontuário:", errEquip.message);
            return res.status(500).json({ error: errEquip.message });
        }

        if (!rowsEquip || rowsEquip.length === 0) {
            return res.status(404).json({ error: 'Equipamento não encontrado' });
        }

        const equipamento = rowsEquip[0];
        const realId = equipamento.id;

        const queryTimeline = `
            (
                SELECT 
                    c.data_abertura AS data, 
                    c.titulo AS evento, 
                    'Abertura OS' AS tipo, 
                    'Usuário' AS responsavel, 
                    c.status, 
                    c.id AS ref_id, 
                    NULL AS url_anexo 
                FROM chamados c 
                WHERE c.equipamento_id = ?
            )
            UNION ALL
            (
                SELECT 
                    h.data_registro AS data, 
                    h.texto_historico AS evento, 
                    'Intervenção Técnica' AS tipo, 
                    h.tecnico_nome AS responsavel, 
                    h.status_momento AS status, 
                    c.id AS ref_id, 
                    COALESCE(d.url_arquivo, h.arquivo_url) AS url_anexo
                FROM chamados_historico h 
                JOIN chamados c ON h.chamado_id = c.id 
                LEFT JOIN documentos d ON d.chamado_id = c.id AND h.texto_historico LIKE CONCAT('%', d.nome_original, '%')
                WHERE c.equipamento_id = ?
            )
            UNION ALL
            (
                SELECT 
                    data_registro AS data, 
                    texto_historico AS evento, 
                    'Preventiva' AS tipo, 
                    tecnico_nome AS responsavel, 
                    status_momento AS status, 
                    0 AS ref_id, 
                    arquivo_url AS url_anexo
                FROM chamados_historico 
                WHERE texto_historico LIKE CONCAT('%[ID EQUIP: ', ?, ']%')
            )
            UNION ALL
            (
                SELECT 
                    data_movimentacao AS data, 
                    descricao_log AS evento, 
                    'Movimentação' AS tipo, 
                    tecnico_nome AS responsavel, 
                    status_novo AS status, 
                    0 AS ref_id, 
                    NULL AS url_anexo
                FROM equipamentos_historico 
                WHERE equipamento_id = ?
            )
            UNION ALL
            (
                SELECT 
                    data_programada AS data, 
                    CONCAT('[PLANEJADA] ', titulo, ' (Motivo: ', IFNULL(motivo_janela, 'Não informado'), ')') AS evento, 
                    'Manutenção Planejada' AS tipo, 
                    criado_por_nome AS responsavel, 
                    status, 
                    IFNULL(chamado_execucao_id, 0) AS ref_id, 
                    NULL AS url_anexo
                FROM manutencoes_planejadas 
                WHERE equipamento_id = ?
            )
            ORDER BY data DESC
        `;

        const queryOrcamentos = `
            SELECT 
                oi.id,
                oi.orcamento_id,
                oi.chamado_id,
                oi.item_titulo,
                oi.descricao_proposta,
                oi.valor_unitario,
                o.codigo_orcamento,
                o.data_emissao,
                o.status AS orcamento_status,
                COALESCE(f.nome_fantasia, f.razao_social, 'Prestador Autorizado') AS fornecedor_nome
            FROM orcamentos_externos_itens oi
            INNER JOIN orcamentos_externos o ON oi.orcamento_id = o.id
            LEFT JOIN fornecedores f ON o.fornecedor_id = f.id
            LEFT JOIN chamados c ON oi.chamado_id = c.id
            WHERE oi.equipamento_id = ? OR c.equipamento_id = ?
            ORDER BY o.id DESC
        `;

        db.query(queryTimeline, [realId, realId, realId, realId, realId], (errTime, timeline) => {
            if (errTime) {
                console.error("❌ Erro na timeline:", errTime.message);
                return res.status(500).json({ error: errTime.message });
            }

            db.query(queryOrcamentos, [realId, realId], (errOrc, orcamentos) => {
                if (errOrc) console.error("⚠️ Alerta nos orçamentos do prontuário:", errOrc.message);

                const custoFinal = Number(equipamento.custo_total_acumulado) || 0;

                return res.json({
                    dados: equipamento,                      // Compatibilidade com seu JSX original
                    equipamento: equipamento,                // Fallback
                    custoAcumulado: custoFinal,              // Alimenta o card topo e card lateral
                    timeline: timeline || [],
                    orcamentos: orcamentos || []
                });
            });
        });
    });
});

// =========================================================================
// ⚖️ MÓDULO: METROLOGIA, CALIBRAÇÃO E VALIDAÇÃO (RDC 2 / ANVISA)
// =========================================================================

// 1. Painel Geral de Cronograma Metrológico
app.get('/api/calibracoes', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const query = `
        SELECT 
            e.id AS equipamento_id,
            e.nome AS equipamento_nome,
            e.patrimonio,
            e.modelo,
            e.fabricante,
            e.status,
            s.nome AS setor_nome,
            t.nome AS tipo_nome,
            e.periodicidade_calibracao_meses,
            e.data_ultima_calibracao,
            e.data_proxima_calibracao,
            e.certificado_calibracao_atual,
            DATEDIFF(e.data_proxima_calibracao, CURDATE()) AS dias_restantes,
            CASE 
                WHEN e.data_proxima_calibracao IS NULL THEN 'Pendente Primeira Calibração'
                WHEN DATEDIFF(e.data_proxima_calibracao, CURDATE()) < 0 THEN 'Vencido'
                WHEN DATEDIFF(e.data_proxima_calibracao, CURDATE()) <= 30 THEN 'Crítico (Até 30 dias)'
                WHEN DATEDIFF(e.data_proxima_calibracao, CURDATE()) <= 60 THEN 'Atenção (31 a 60 dias)'
                ELSE 'Em Dia'
            END AS situacao_metrologica
        FROM equipamentos e
        LEFT JOIN setores s ON e.setor_id = s.id
        LEFT JOIN tipos_equipamentos t ON e.tipo_id = t.id
        WHERE e.exige_calibracao = 1
          AND e.status NOT IN ('Baixado/Quebrado')
        ORDER BY dias_restantes ASC, e.nome ASC
    `;

    db.query(query, (err, results) => {
        if (err) {
            console.error("❌ Erro ao listar calibrações:", err.message);
            return res.status(500).json({ error: err.message });
        }
        res.json(results || []);
    });
});

// 2. Histórico de Todas as Calibrações de um Equipamento Específico
app.get('/api/equipamentos/:id/calibracoes', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const { id } = req.params;
    const query = `
        SELECT 
            c.*,
            COALESCE(f.nome_fantasia, f.razao_social, c.orgao_laboratorio, 'Laboratório Externo') AS laboratorio_nome
        FROM calibracoes c
        LEFT JOIN fornecedores f ON c.fornecedor_id = f.id
        WHERE c.equipamento_id = ?
        ORDER BY c.data_calibracao DESC, c.id DESC
    `;

    db.query(query, [id], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results || []);
    });
});

// 3. Registrar Laudo / Certificado de Calibração (Transacional)
app.post('/api/calibracoes', permitirApenas(['admin', 'coordenador', 'tecnico']), uploadCertificado.single('certificado_pdf'), (req, res) => {
    const {
        equipamento_id,
        fornecedor_id,
        numero_certificado,
        orgao_laboratorio,
        data_calibracao,
        data_validade,
        resultado_parecer,
        erro_maximo_encontrado,
        incerteza_medicao,
        observacoes,
        tecnico_responsavel
    } = req.body;

    if (!equipamento_id || !numero_certificado || !data_calibracao || !data_validade) {
        return res.status(400).json({ error: "Equipamento, número do certificado, data da calibração e validade são obrigatórios." });
    }

    const url_certificado = req.file ? `/uploads/certificados/${req.file.filename}` : null;
    const v_equip_id = Number(equipamento_id);
    const v_fornecedor_id = fornecedor_id && fornecedor_id !== "" && fornecedor_id !== "null" ? Number(fornecedor_id) : null;
    const v_tecnico = tecnico_responsavel || 'Técnico Responsável';

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        // 1. Grava no histórico detalhado de calibrações
        const queryInsert = `
            INSERT INTO calibracoes (
                equipamento_id, fornecedor_id, numero_certificado, orgao_laboratorio,
                data_calibracao, data_validade, resultado_parecer, erro_maximo_encontrado,
                incerteza_medicao, url_certificado_pdf, observacoes, tecnico_responsavel
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        const valuesInsert = [
            v_equip_id,
            v_fornecedor_id,
            numero_certificado.trim(),
            orgao_laboratorio || null,
            data_calibracao,
            data_validade,
            resultado_parecer || 'Aprovado',
            erro_maximo_encontrado || null,
            incerteza_medicao || null,
            url_certificado,
            observacoes || null,
            v_tecnico
        ];

        conn.query(queryInsert, valuesInsert, (errIns, resIns) => {
            if (errIns) {
                return conn.rollback(() => {
                    conn.release();
                    res.status(500).json({ error: errIns.message });
                });
            }

            // 2. Atualiza os ponteiros diretos do equipamento
            const queryUpdateEquip = `
                UPDATE equipamentos 
                SET data_ultima_calibracao = ?,
                    data_proxima_calibracao = ?,
                    certificado_calibracao_atual = ?
                WHERE id = ?
            `;

            conn.query(queryUpdateEquip, [data_calibracao, data_validade, numero_certificado.trim(), v_equip_id], (errUp) => {
                if (errUp) {
                    return conn.rollback(() => {
                        conn.release();
                        res.status(500).json({ error: errUp.message });
                    });
                }

                // 3. Adiciona evento na linha do tempo patrimonial
                const descLog = `[CALIBRAÇÃO / VALIDAÇÃO METROLÓGICA] Certificado nº ${numero_certificado.trim()} (${resultado_parecer || 'Aprovado'}). Validade até ${new Date(data_validade).toLocaleDateString('pt-BR')}.`;
                const queryHist = `
                    INSERT INTO equipamentos_historico (
                        equipamento_id, status_anterior, status_novo, descricao_log, tecnico_nome, data_movimentacao
                    ) VALUES (?, 'Ativo', 'Ativo', ?, ?, NOW())
                `;

                conn.query(queryHist, [v_equip_id, descLog, v_tecnico], (errHist) => {
                    if (errHist) {
                        return conn.rollback(() => {
                            conn.release();
                            res.status(500).json({ error: errHist.message });
                        });
                    }

                    conn.commit((errCommit) => {
                        if (errCommit) {
                            return conn.rollback(() => {
                                conn.release();
                                res.status(500).json({ error: errCommit.message });
                            });
                        }
                        conn.release();
                        res.status(201).json({
                            message: "Calibração registrada e ativo atualizado com sucesso! ⚖️📋",
                            id: resIns.insertId,
                            url_certificado_pdf: url_certificado
                        });
                    });
                });
            });
        });
    });
});

// 4. Configurar se o Equipamento exige Calibração e a Periodicidade
app.patch('/api/equipamentos/:id/parametros-calibracao', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;
    const { exige_calibracao, periodicidade_calibracao_meses } = req.body;

    const v_exige = exige_calibracao ? 1 : 0;
    const v_periodo = Number(periodicidade_calibracao_meses) || 12;

    const query = `
        UPDATE equipamentos 
        SET exige_calibracao = ?,
            periodicidade_calibracao_meses = ?
        WHERE id = ?
    `;

    db.query(query, [v_exige, v_periodo, id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: "Parâmetros metrológicos do ativo atualizados com sucesso!" });
    });
});

// -------------------------------------------------------------------------
// ROTAS DE USUÁRIOS & AUTENTICAÇÃO
// -------------------------------------------------------------------------

app.post('/api/login', (req, res) => {
    const { login, senha } = req.body;
    const query = "SELECT * FROM usuarios WHERE LOWER(login) = LOWER(?) LIMIT 1";

    db.query(query, [login], async (err, results) => {
        if (err) return res.status(500).json({ error: "Erro no banco" });
        if (results.length === 0) return res.status(401).json({ error: "Usuário não encontrado" });

        const user = results[0];

        if (user.ativo === 0 || user.ativo === false) {
            return res.status(403).json({ error: "Este usuário foi desativado. Contate o administrador do sistema." });
        }

        const senhaCorreta = await bcrypt.compare(senha, user.senha);

        if (senhaCorreta) {
            res.json({ id: user.id, nome: user.nome, nivel: user.nivel });
        } else {
            res.status(401).json({ error: "Senha incorreta" });
        }
    });
});

app.patch('/api/usuarios/alterar-senha', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), async (req, res) => {
    const { id, senhaAtual, novaSenha } = req.body;

    if (!id || !senhaAtual || !novaSenha) {
        return res.status(400).json({ error: "Preencha todos os campos." });
    }

    db.query("SELECT senha, ativo FROM usuarios WHERE id = ?", [id], async (err, results) => {
        if (err || results.length === 0) return res.status(500).json({ error: "Usuário não encontrado." });

        const user = results[0];

        if (user.ativo === 0 || user.ativo === false) {
            return res.status(403).json({ error: "Usuário desativado." });
        }

        try {
            const senhaOk = await bcrypt.compare(senhaAtual, user.senha);
            if (!senhaOk) {
                return res.status(401).json({ error: "A senha atual está incorreta." });
            }

            const novoHash = await bcrypt.hash(novaSenha, saltRounds);
            db.query("UPDATE usuarios SET senha = ? WHERE id = ?", [novoHash, id], (err) => {
                if (err) return res.status(500).json({ error: "Erro ao salvar nova senha." });
                res.json({ message: "Senha alterada com sucesso!" });
            });
        } catch (e) {
            res.status(500).json({ error: "Erro interno no servidor." });
        }
    });
});

// Liberado para coordenador e tecnico também poderem listar colaboradores no módulo de EPIs
app.get('/api/usuarios', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const incluirInativos = req.query.todos === '1';
    const whereClause = incluirInativos ? '' : 'WHERE (ativo = 1 OR ativo IS NULL)';

    const query = `
        SELECT id, nome, login, nivel, COALESCE(ativo, 1) AS ativo
        FROM usuarios
        ${whereClause}
        ORDER BY nome ASC
    `;
    db.query(query, (err, result) => {
        if (err) return res.status(500).json(err);
        res.json(result || []);
    });
});

app.post('/api/usuarios', permitirApenas(['admin']), async (req, res) => {
    const { nome, login, senha, nivel } = req.body;
    try {
        const hash = await bcrypt.hash(senha, saltRounds);
        const query = "INSERT INTO usuarios (nome, login, senha, nivel, ativo) VALUES (?, ?, ?, ?, 1)";
        db.query(query, [nome, login, hash, nivel], (err) => {
            if (err) return res.status(400).json({ error: "Login já em uso." });
            res.json({ message: "Usuário criado!" });
        });
    } catch (err) {
        res.status(500).json(err);
    }
});

app.put('/api/usuarios/:id', permitirApenas(['admin']), async (req, res) => {
    const { id } = req.params;
    const { nome, login, nivel, senha_nova } = req.body;
    try {
        if (senha_nova) {
            const hash = await bcrypt.hash(senha_nova, saltRounds);
            const query = "UPDATE usuarios SET nome=?, login=?, nivel=?, senha=? WHERE id=?";
            db.query(query, [nome, login, nivel, hash, id], (err) => {
                if (err) return res.status(400).json(err);
                res.json({ message: "Usuário e senha atualizados!" });
            });
        } else {
            const query = "UPDATE usuarios SET nome=?, login=?, nivel=? WHERE id=?";
            db.query(query, [nome, login, nivel, id], (err) => {
                if (err) return res.status(400).json(err);
                res.json({ message: "Usuário atualizado!" });
            });
        }
    } catch (err) {
        res.status(500).json(err);
    }
});

app.delete('/api/usuarios/:id', permitirApenas(['admin']), (req, res) => {
    const { id } = req.params;
    if (id == "1") return res.status(403).json({ error: "Não é possível excluir o administrador mestre." });

    const query = "UPDATE usuarios SET ativo = 0 WHERE id = ?";
    db.query(query, [id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: "Usuário desativado com sucesso! O histórico de chamados foi preservado." });
    });
});

// Rota para reativar usuário desativado
app.patch('/api/usuarios/:id/reativar', permitirApenas(['admin']), (req, res) => {
    const { id } = req.params;
    db.query("UPDATE usuarios SET ativo = 1 WHERE id = ?", [id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: "Acesso reativado com sucesso!" });
    });
});

app.get('/api/tecnicos', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const query = `
        SELECT id, nome 
        FROM usuarios 
        WHERE nivel IN ('tecnico', 'admin', 'coordenador') 
          AND (ativo = 1 OR ativo IS NULL)
        ORDER BY nome ASC
    `;
    db.query(query, (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result || []);
    });
});

// =========================================================================
// MÓDULO COMPLETO DE EPIs (NR-6) — CATÁLOGO, ENTREGAS, ESTOQUE E HISTÓRICO
// =========================================================================

// 1. LISTAR CATÁLOGO DE EPIs
app.get('/api/epis/catalogo', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const query = `
        SELECT * FROM epis_catalogo
        WHERE ativo = 1
        ORDER BY nome ASC
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results || []);
    });
});

// 2. CADASTRAR NOVO EPI NO CATÁLOGO
app.post('/api/epis/catalogo', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { nome, categoria, numero_ca, validade_ca, vida_util_dias, estoque_atual, estoque_minimo } = req.body;

    if (!nome || !numero_ca) {
        return res.status(400).json({ error: "Nome do EPI e Número do C.A. são obrigatórios." });
    }

    const query = `
        INSERT INTO epis_catalogo (nome, categoria, numero_ca, validade_ca, vida_util_dias, estoque_atual, estoque_minimo)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    const values = [
        nome.trim(),
        categoria || 'Geral',
        numero_ca.trim(),
        validade_ca || null,
        Number(vida_util_dias) || 180,
        Number(estoque_atual) || 0,
        Number(estoque_minimo) || 2
    ];

    db.query(query, values, (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ message: "EPI cadastrado no catálogo!", id: result.insertId });
    });
});

// 3. ATUALIZAR EPI / REPOR ESTOQUE NO CATÁLOGO
app.put('/api/epis/catalogo/:id', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;
    const { nome, categoria, numero_ca, validade_ca, vida_util_dias, estoque_atual, estoque_minimo } = req.body;

    const query = `
        UPDATE epis_catalogo
        SET nome = ?, categoria = ?, numero_ca = ?, validade_ca = ?,
            vida_util_dias = ?, estoque_atual = ?, estoque_minimo = ?
        WHERE id = ?
    `;
    const values = [
        nome,
        categoria || 'Geral',
        numero_ca,
        validade_ca || null,
        Number(vida_util_dias) || 180,
        Number(estoque_atual) || 0,
        Number(estoque_minimo) || 2,
        id
    ];

    db.query(query, values, (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: "EPI atualizado com sucesso!" });
    });
});

// 4. LISTAR TODAS AS ENTREGAS COM SEUS ITENS (PARA PAINEL E RELATÓRIOS)
app.get('/api/epis', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const query = `
        SELECT 
            e.id AS entrega_id,
            e.usuario_id,
            u.nome AS usuario_nome,
            u.login AS usuario_login,
            u.nivel AS usuario_nivel,
            e.data_entrega,
            e.url_termo,
            (e.assinatura_base64 IS NOT NULL AND e.assinatura_base64 != '') AS possui_assinatura_digital,
            e.observacao,
            i.id AS item_id,
            i.epi_id,
            COALESCE(c.nome, i.descricao_avulsa) AS epi_nome,
            c.categoria AS epi_categoria,
            i.numero_ca_momento AS numero_ca,
            i.quantidade,
            i.motivo_entrega,
            i.data_vencimento_uso,
            i.status_item,
            i.data_devolucao,
            DATEDIFF(i.data_vencimento_uso, CURDATE()) AS dias_para_vencer
        FROM epis_entregas e
        JOIN usuarios u ON e.usuario_id = u.id
        JOIN epis_entrega_itens i ON i.entrega_id = e.id
        LEFT JOIN epis_catalogo c ON i.epi_id = c.id
        ORDER BY e.data_entrega DESC, e.id DESC, i.id ASC
    `;

    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results || []);
    });
});

// 5. PRONTUÁRIO COMPLETO DE UM COLABORADOR (HISTÓRICO + TERMO PARA IMPRESSÃO)
app.get('/api/epis/colaborador/:usuario_id', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { usuario_id } = req.params;
    const query = `
        SELECT 
            e.id AS entrega_id,
            e.data_entrega,
            e.url_termo,
            e.assinatura_base64,
            e.observacao,
            resp.nome AS responsavel_nome,
            i.id AS item_id,
            COALESCE(c.nome, i.descricao_avulsa) AS epi_nome,
            i.numero_ca_momento AS numero_ca,
            i.quantidade,
            i.motivo_entrega,
            i.data_vencimento_uso,
            i.status_item,
            i.data_devolucao,
            i.motivo_devolucao,
            DATEDIFF(i.data_vencimento_uso, CURDATE()) AS dias_para_vencer
        FROM epis_entregas e
        JOIN epis_entrega_itens i ON i.entrega_id = e.id
        LEFT JOIN epis_catalogo c ON i.epi_id = c.id
        LEFT JOIN usuarios resp ON e.responsavel_id = resp.id
        WHERE e.usuario_id = ?
        ORDER BY e.data_entrega DESC, e.id DESC
    `;

    db.query(query, [usuario_id], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results || []);
    });
});

// 6. REGISTRAR NOVA ENTREGA (MÚLTIPLOS EPIs + BAIXA DE ESTOQUE + ASSINATURA OU PDF)
app.post('/api/epis', permitirApenas(['admin', 'coordenador', 'tecnico']), uploadDocumento.single('termo_pdf'), (req, res) => {
    const { usuario_id, responsavel_id, data_entrega, observacao, assinatura_base64, itens } = req.body;

    if (!usuario_id) {
        return res.status(400).json({ error: "Selecione o colaborador." });
    }

    let listaItens = [];
    try {
        listaItens = typeof itens === 'string' ? JSON.parse(itens) : itens;
    } catch (e) {
        return res.status(400).json({ error: "Formato inválido da lista de EPIs." });
    }

    if (!Array.isArray(listaItens) || listaItens.length === 0) {
        return res.status(400).json({ error: "Adicione pelo menos um EPI na entrega." });
    }

    const url_termo = req.file ? `/uploads/${req.file.filename}` : null;
    const v_data = data_entrega || new Date().toISOString().split('T')[0];

    db.beginTransaction((err) => {
        if (err) return res.status(500).json({ error: err.message });

        const sqlEntrega = `
            INSERT INTO epis_entregas (usuario_id, responsavel_id, data_entrega, url_termo, assinatura_base64, observacao)
            VALUES (?, ?, ?, ?, ?, ?)
        `;
        const valEntrega = [
            Number(usuario_id),
            responsavel_id ? Number(responsavel_id) : null,
            v_data,
            url_termo,
            assinatura_base64 || null,
            observacao || null
        ];

        db.query(sqlEntrega, valEntrega, (err, resultEntrega) => {
            if (err) {
                return db.rollback(() => res.status(500).json({ error: err.message }));
            }

            const entregaId = resultEntrega.insertId;

            // Insere cada item e dá baixa no estoque quando vinculado ao catálogo
            const tarefas = listaItens.map(item => {
                return new Promise((resolve, reject) => {
                    const qtd = Number(item.quantidade) || 1;
                    const vidaDias = Number(item.vida_util_dias) || 180;

                    // Calcula data de vencimento se não vier preenchida
                    let dataVenc = item.data_vencimento_uso || null;
                    if (!dataVenc && vidaDias > 0) {
                        const dt = new Date(v_data + 'T12:00:00');
                        dt.setDate(dt.getDate() + vidaDias);
                        dataVenc = dt.toISOString().split('T')[0];
                    }

                    const sqlItem = `
                        INSERT INTO epis_entrega_itens 
                        (entrega_id, epi_id, descricao_avulsa, numero_ca_momento, quantidade, motivo_entrega, data_vencimento_uso)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                    `;
                    const valItem = [
                        entregaId,
                        item.epi_id ? Number(item.epi_id) : null,
                        item.descricao_avulsa || null,
                        item.numero_ca || '---',
                        qtd,
                        item.motivo_entrega || 'Primeira Entrega',
                        dataVenc
                    ];

                    db.query(sqlItem, valItem, (errItem) => {
                        if (errItem) return reject(errItem);

                        if (item.epi_id) {
                            db.query(
                                `UPDATE epis_catalogo SET estoque_atual = GREATEST(0, estoque_atual - ?) WHERE id = ?`,
                                [qtd, Number(item.epi_id)],
                                (errEst) => (errEst ? reject(errEst) : resolve())
                            );
                        } else {
                            resolve();
                        }
                    });
                });
            });

            Promise.all(tarefas)
                .then(() => {
                    db.commit((errCommit) => {
                        if (errCommit) {
                            return db.rollback(() => res.status(500).json({ error: errCommit.message }));
                        }
                        res.status(201).json({
                            message: "Entrega de EPIs registrada com sucesso! 🥽✅",
                            entrega_id: entregaId
                        });
                    });
                })
                .catch((errTask) => {
                    db.rollback(() => res.status(500).json({ error: errTask.message }));
                });
        });
    });
});

// 7. REGISTRAR DEVOLUÇÃO OU DESCARTE DE UM ITEM (SEM APAGAR HISTÓRICO)
app.put('/api/epis/itens/:item_id/devolver', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { item_id } = req.params;
    const { status_item, motivo_devolucao, retornar_estoque } = req.body;

    const novoStatus = status_item === 'Descartado' ? 'Descartado' : 'Devolvido';

    db.query(`SELECT epi_id, quantidade FROM epis_entrega_itens WHERE id = ?`, [item_id], (err, rows) => {
        if (err || rows.length === 0) {
            return res.status(404).json({ error: "Item de EPI não encontrado." });
        }

        const item = rows[0];
        const sqlUpd = `
            UPDATE epis_entrega_itens
            SET status_item = ?, data_devolucao = CURDATE(), motivo_devolucao = ?
            WHERE id = ?
        `;

        db.query(sqlUpd, [novoStatus, motivo_devolucao || null, item_id], (errUpd) => {
            if (errUpd) return res.status(500).json({ error: errUpd.message });

            // Se foi devolvido em boas condições e marcado para voltar ao estoque
            if (retornar_estoque && item.epi_id && novoStatus === 'Devolvido') {
                db.query(
                    `UPDATE epis_catalogo SET estoque_atual = estoque_atual + ? WHERE id = ?`,
                    [item.quantidade, item.epi_id]
                );
            }

            res.json({ message: `EPI marcado como ${novoStatus}!` });
        });
    });
});

// 8. EXCLUIR ENTREGA (APENAS PARA CORREÇÃO DE LANÇAMENTO ERRADO)
app.delete('/api/epis/:id', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;
    db.query("DELETE FROM epis_entregas WHERE id = ?", [id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: "Registro de entrega removido!" });
    });
});

// -------------------------------------------------------------------------
// RELATÓRIOS GERAIS
// -------------------------------------------------------------------------

// 1. RELATÓRIO DE ESTOQUE POR LOCAL (JSON)
app.get('/api/relatorios/estoque-local', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { local_estoque_id, data_inicio, data_fim, tipo_registro } = req.query;

    let query = `
        SELECT * FROM (
            -- 1. Bloco de Insumos / Peças
            SELECT 
                i.id, 
                i.nome, 
                IFNULL(i.referencia, '---') AS referencia, 
                i.quantidade, 
                i.valor_unitario, 
                IFNULL(i.data_cadastro, NOW()) AS data_cadastro,
                'Insumo' AS tipo_registro, 
                i.local_estoque_id, 
                l.nome AS nome_estoque, 
                IFNULL(i.descricao, 'Sem descrição informada') AS descricao
            FROM itens_estoque i
            JOIN locais_estoque l ON i.local_estoque_id = l.id
            
            UNION ALL
            
            -- 2. Bloco de Equipamentos
            SELECT 
                e.id, 
                CONCAT(e.nome, ' (S/N: ', IFNULL(e.num_serie, 'N/A'), ')') AS nome,
                IFNULL(e.patrimonio, 'S/Patrimônio') AS referencia, 
                1 AS quantidade, 
                IFNULL(e.valor, 0.00) AS valor_unitario, -- 👈 CORRIGIDO: Puxa o valor de aquisição real do ativo
                IFNULL(e.data_ultima_preventiva, CURDATE()) AS data_cadastro,
                'Equipamento' AS tipo_registro, 
                e.local_estoque_id, 
                l.nome AS nome_estoque, 
                CONCAT('Modelo: ', IFNULL(e.modelo, 'Não informado'), ' | Fabricante: ', IFNULL(e.fabricante, 'Não informado')) AS descricao
            FROM equipamentos e
            JOIN locais_estoque l ON e.local_estoque_id = l.id
        ) AS tabela_consolidada
        WHERE 1=1
    `;
    const queryParams = [];

    if (local_estoque_id && local_estoque_id !== 'todos') {
        query += ` AND local_estoque_id = ?`;
        queryParams.push(Number(local_estoque_id));
    }

    if (tipo_registro && tipo_registro !== 'todos') {
        query += ` AND tipo_registro = ?`;
        queryParams.push(tipo_registro);
    }

    if (data_inicio && data_fim) {
        query += ` AND data_cadastro BETWEEN ? AND ?`;
        queryParams.push(`${data_inicio} 00:00:00`, `${data_fim} 23:59:59`);
    }

    query += ` ORDER BY nome_estoque ASC, tipo_registro DESC, nome ASC`;

    db.query(query, queryParams, (err, result) => {
        if (err) {
            console.error("❌ Erro ao gerar relatório consolidado:", err);
            return res.status(500).json({ error: err.message });
        }
        res.json(result || []);
    });
});

// 2. EXPORTAR ESTOQUE POR LOCAL (.XLSX)
app.get('/api/relatorios/exportar/estoque-local', permitirApenas(['admin', 'coordenador']), async (req, res) => {
    try {
        const { local_estoque_id, data_inicio, data_fim, tipo_registro } = req.query;

        let query = `
            SELECT * FROM (
                SELECT 
                    i.id, 
                    i.nome, 
                    IFNULL(i.referencia, '---') AS referencia, 
                    i.quantidade, 
                    i.valor_unitario, 
                    IFNULL(i.data_cadastro, NOW()) AS data_cadastro,
                    'Insumo' AS tipo_registro, 
                    i.local_estoque_id, 
                    l.nome AS nome_estoque, 
                    IFNULL(i.descricao, 'Sem descrição informada') AS descricao
                FROM itens_estoque i
                JOIN locais_estoque l ON i.local_estoque_id = l.id
                
                UNION ALL
                
                SELECT 
                    e.id, 
                    CONCAT(e.nome, ' (S/N: ', IFNULL(e.num_serie, 'N/A'), ')') AS nome,
                    IFNULL(e.patrimonio, 'S/Patrimônio') AS referencia, 
                    1 AS quantidade, 
                    IFNULL(e.valor, 0.00) AS valor_unitario, -- 👈 CORRIGIDO: Puxa o valor do ativo
                    IFNULL(e.data_ultima_preventiva, CURDATE()) AS data_cadastro,
                    'Equipamento' AS tipo_registro, 
                    e.local_estoque_id, 
                    l.nome AS nome_estoque, 
                    CONCAT('Modelo: ', IFNULL(e.modelo, 'Não informado'), ' | Fabricante: ', IFNULL(e.fabricante, 'Não informado')) AS descricao
                FROM equipamentos e
                JOIN locais_estoque l ON e.local_estoque_id = l.id
            ) AS tabela_consolidada
            WHERE 1=1
        `;
        const queryParams = [];

        if (local_estoque_id && local_estoque_id !== 'todos') {
            query += ` AND local_estoque_id = ?`;
            queryParams.push(Number(local_estoque_id));
        }

        if (tipo_registro && tipo_registro !== 'todos') {
            query += ` AND tipo_registro = ?`;
            queryParams.push(tipo_registro);
        }

        if (data_inicio && data_fim) {
            query += ` AND data_cadastro BETWEEN ? AND ?`;
            queryParams.push(`${data_inicio} 00:00:00`, `${data_fim} 23:59:59`);
        }

        query += ` ORDER BY nome_estoque ASC, tipo_registro DESC, nome ASC`;

        db.query(query, queryParams, async (err, results) => {
            if (err) return res.status(500).json({ error: err.message });

            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Balanço de Estoque');

            worksheet.columns = [
                { header: 'Descrição / Especificação', key: 'nome', width: 35 },
                { header: 'Tipo', key: 'tipo_registro', width: 16 },
                { header: 'Origem / Estoque', key: 'nome_estoque', width: 25 },
                { header: 'Ref / Patrimônio', key: 'referencia', width: 20 },
                { header: 'Qtd', key: 'quantidade', width: 12 },
                { header: 'Preço Unit. (R$)', key: 'valor_unitario', width: 18 },
                { header: 'Subtotal (R$)', key: 'subtotal', width: 18 },
                { header: 'Detalhes / Observações', key: 'descricao', width: 40 }
            ];

            worksheet.getRow(1).eachCell((cell) => {
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
            });

            results.forEach(row => {
                const subtotal = Number(row.quantidade || 0) * Number(row.valor_unitario || 0);
                worksheet.addRow({
                    nome: row.nome,
                    tipo_registro: row.tipo_registro,
                    nome_estoque: row.nome_estoque,
                    referencia: row.referencia,
                    quantidade: Number(row.quantidade || 0),
                    valor_unitario: Number(row.valor_unitario || 0).toFixed(2),
                    subtotal: subtotal.toFixed(2),
                    descricao: row.descricao
                });
            });

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', `attachment; filename=balanco_estoque_local_${data_inicio || 'inicio'}_a_${data_fim || 'fim'}.xlsx`);

            await workbook.xlsx.write(res);
            res.end();
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// 3. INVENTÁRIO GERAL (JSON)
app.get('/api/relatorios/inventario-geral', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { data_inicio, data_fim, setor_id, status, tipo_id, tipo_equipamento_id } = req.query;

    const inicio = data_inicio ? data_inicio + ' 00:00:00' : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0] + ' 00:00:00';
    const fim = data_fim ? data_fim + ' 23:59:59' : new Date().toISOString().split('T')[0] + ' 23:59:59';

    let queryParams = [inicio, fim, inicio, fim];
    let filtrosAdicionais = [];

    if (setor_id && setor_id !== 'todos') {
        filtrosAdicionais.push('e.setor_id = ?');
        queryParams.push(Number(setor_id));
    }

    if (status && status !== 'todos') {
        filtrosAdicionais.push('e.status = ?');
        queryParams.push(status);
    }

    const tipoFiltro = tipo_id || tipo_equipamento_id;
    if (tipoFiltro && tipoFiltro !== 'todos') {
        filtrosAdicionais.push('(e.tipo_id = ? OR e.tipo_equipamento_id = ?)');
        queryParams.push(Number(tipoFiltro), Number(tipoFiltro));
    }

    const clausulaWhere = filtrosAdicionais.length > 0 
        ? `WHERE ${filtrosAdicionais.join(' AND ')}` 
        : '';

    const query = `
        SELECT
            e.id, 
            e.nome, 
            e.modelo, 
            e.patrimonio, 
            e.fabricante as marca, 
            e.status,
            IFNULL(s.nome, 'Sem Setor') as setor_nome,
            IFNULL(t.nome, 'Sem Tipo') as tipo_nome,
            (
                SELECT IFNULL(SUM(c.custo_servico), 0) 
                FROM chamados c 
                WHERE c.equipamento_id = e.id AND c.data_abertura BETWEEN ? AND ?
            ) +
            (
                SELECT IFNULL(SUM(ci.quantidade * ci.valor_unitario_na_epoca), 0)
                FROM chamados_itens ci
                JOIN chamados ch ON ci.chamado_id = ch.id
                WHERE ch.equipamento_id = e.id AND ch.data_abertura BETWEEN ? AND ?
            ) + IFNULL(e.valor, 0) as total_gasto
        FROM equipamentos e
        LEFT JOIN setores s ON e.setor_id = s.id
        LEFT JOIN tipos_equipamentos t ON e.tipo_id = t.id
        ` + clausulaWhere + `
        ORDER BY total_gasto DESC, s.nome ASC, e.nome ASC
    `;

    db.query(query, queryParams, (err, results) => {
        if (err) {
            console.error("❌ Erro ao gerar inventário avançado:", err.message);
            return res.status(500).json({ error: err.message });
        }
        res.json(results || []);
    });
});

// 4. CUSTOS POR SETOR (JSON)
app.get('/api/relatorios/custos-setor', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { data_inicio, data_fim, setor_id } = req.query;

    const inicio = data_inicio || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0] + ' 00:00:00';
    const fim = data_fim || new Date().toISOString().split('T')[0] + ' 23:59:59';

    let queryParams = [inicio, fim];
    let filterSetor = '';

    if (setor_id && setor_id !== 'todos') {
        filterSetor = 'AND s.id = ?';
        queryParams.push(setor_id);
    }

    const sql = `
        WITH RECURSIVE ArvoreSetores AS (
            SELECT id, setor_pai_id, nome, CAST(nome AS CHAR(1000)) as caminho
            FROM setores
            WHERE setor_pai_id IS NULL OR setor_pai_id = 0
            
            UNION ALL
            
            SELECT filho.id, filho.setor_pai_id, filho.nome, CONCAT(pai.caminho, ' > ', filho.nome)
            FROM setores filho
            INNER JOIN ArvoreSetores pai ON filho.setor_pai_id = pai.id
        )
        SELECT 
            s.id AS setor_id,
            s.caminho AS nome_setor,
            COUNT(c.id) AS total_chamados,
            SUM(COALESCE(c.custo_servico, 0)) AS total_custo_servico,
            SUM(COALESCE(ci.total_pecas, 0)) AS total_custo_pecas,
            (SUM(COALESCE(c.custo_servico, 0)) + SUM(COALESCE(ci.total_pecas, 0))) AS custo_total_geral
        FROM ArvoreSetores s
        LEFT JOIN chamados c ON c.setor_id = s.id AND c.data_abertura BETWEEN ? AND ?
        LEFT JOIN (
            SELECT chamado_id, SUM(quantidade * valor_unitario_na_epoca) AS total_pecas
            FROM chamados_itens
            GROUP BY chamado_id
        ) ci ON ci.chamado_id = c.id
        WHERE 1=1 ${filterSetor}
        GROUP BY s.id, s.caminho
        ORDER BY custo_total_geral DESC, s.caminho ASC
    `;

    db.query(sql, queryParams, (err, result) => {
        if (err) {
            console.error("❌ Erro ao gerar relatório por setor:", err.message);
            return res.status(500).json({ error: err.message });
        }
        res.json(result || []);
    });
});

// 5. DETALHAMENTO DE OSs POR SETOR (DRILL-DOWN)
app.get('/api/relatorios/chamados-detalhes-setor', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { setor_id, data_inicio, data_fim } = req.query;

    if (!setor_id) {
        return res.status(400).json({ error: "Setor é obrigatório." });
    }

    const inicio = data_inicio || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0] + ' 00:00:00';
    const fim = data_fim || new Date().toISOString().split('T')[0] + ' 23:59:59';

    const sql = `
        SELECT 
            c.id, 
            c.titulo, 
            c.status, 
            c.data_abertura, 
            c.tecnico_responsavel, 
            e.nome AS equipamento_nome, 
            e.patrimonio AS equipamento_patrimonio,
            COALESCE(c.custo_servico, 0) AS custo_servico,
            COALESCE(ci.total_pecas, 0) AS custo_pecas,
            (COALESCE(c.custo_servico, 0) + COALESCE(ci.total_pecas, 0)) AS custo_total
        FROM chamados c
        LEFT JOIN equipamentos e ON c.equipamento_id = e.id
        LEFT JOIN (
            SELECT chamado_id, SUM(quantidade * valor_unitario_na_epoca) AS total_pecas
            FROM chamados_itens
            GROUP BY chamado_id
        ) ci ON ci.chamado_id = c.id
        WHERE c.setor_id = ? AND c.data_abertura BETWEEN ? AND ?
        ORDER BY c.data_abertura DESC
    `;

    db.query(sql, [Number(setor_id), inicio, fim], (err, results) => {
        if (err) {
            console.error("❌ Erro ao buscar detalhamento de OSs do setor:", err.message);
            return res.status(500).json({ error: err.message });
        }
        res.json(results || []);
    });
});

// 6. QUANTIDADE DE CHAMADOS POR SETOR (JSON)
app.get('/api/relatorios/chamados-setor', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { data_inicio, data_fim, setor_id } = req.query;

    const inicio = data_inicio || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const fim = data_fim || new Date().toISOString().split('T')[0];

    let queryParams = [inicio, fim];
    let filterSetor = '';

    if (setor_id && setor_id !== 'todos') {
        filterSetor = 'AND s.id = ?';
        queryParams.push(Number(setor_id));
    }

    const sql = `
        WITH RECURSIVE ArvoreSetores AS (
            SELECT id, setor_pai_id, nome, CAST(nome AS CHAR(1000)) as caminho
            FROM setores
            WHERE setor_pai_id IS NULL OR setor_pai_id = 0
            
            UNION ALL
            
            SELECT filho.id, filho.setor_pai_id, filho.nome, CONCAT(pai.caminho, ' > ', filho.nome)
            FROM setores filho
            INNER JOIN ArvoreSetores pai ON filho.setor_pai_id = pai.id
        )
        SELECT 
            s.id AS setor_id,
            s.caminho AS nome_setor,
            COUNT(c.id) AS total_chamados
        FROM ArvoreSetores s
        LEFT JOIN chamados c ON c.setor_id = s.id AND DATE(c.data_abertura) BETWEEN ? AND ?
        WHERE 1=1 ${filterSetor}
        GROUP BY s.id, s.caminho
        HAVING total_chamados > 0
        ORDER BY total_chamados DESC, s.caminho ASC
    `;

    db.query(sql, queryParams, (err, result) => {
        if (err) {
            console.error("❌ Erro ao gerar relatório de chamados por setor:", err.message);
            return res.status(500).json({ error: err.message });
        }
        res.json(result || []);
    });
});

// EXPORTAR CRONOGRAMA DE PREVENTIVAS / PMOC (.XLSX)
app.get('/api/relatorios/exportar/preventivas', permitirApenas(['admin', 'coordenador', 'tecnico']), async (req, res) => {
    try {
        const query = `
            SELECT 
                e.id, 
                e.nome, 
                e.patrimonio, 
                s.nome as setor_nome,
                IFNULL(t.nome, 'Geral') as tipo_nome,
                e.periodicidade_preventiva,
                e.data_ultima_preventiva, 
                DATE_ADD(COALESCE(e.data_ultima_preventiva, CURDATE()), INTERVAL e.periodicidade_preventiva DAY) as data_vencimento,
                DATEDIFF(DATE_ADD(COALESCE(e.data_ultima_preventiva, CURDATE()), INTERVAL e.periodicidade_preventiva DAY), CURDATE()) as dias_restantes
            FROM equipamentos e
            LEFT JOIN setores s ON e.setor_id = s.id
            LEFT JOIN tipos_equipamentos t ON e.tipo_id = t.id
            WHERE e.status IN ('Ativo', 'Em Manutenção', 'Inoperante', 'Reserva')
              AND e.periodicidade_preventiva > 0
            ORDER BY dias_restantes ASC
        `;

        db.query(query, async (err, results) => {
            if (err) return res.status(500).json({ error: err.message });

            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Cronograma PMOC');

            worksheet.columns = [
                { header: 'Equipamento', key: 'nome', width: 35 },
                { header: 'Patrimônio', key: 'patrimonio', width: 16 },
                { header: 'Setor / Localização', key: 'setor_nome', width: 25 },
                { header: 'Tipo / Categoria', key: 'tipo_nome', width: 20 },
                { header: 'Ciclo (Dias)', key: 'periodicidade', width: 14 },
                { header: 'Última Preventiva', key: 'ultima', width: 18 },
                { header: 'Próximo Vencimento', key: 'vencimento', width: 20 },
                { header: 'Situação Operacional', key: 'status_prazo', width: 25 }
            ];

            worksheet.getRow(1).eachCell((cell) => {
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF16A34A' } };
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
            });

            results.forEach(row => {
                let statusPrazo = `Restam ${row.dias_restantes} dias`;
                if (row.dias_restantes < 0) statusPrazo = `Atrasada há ${Math.abs(row.dias_restantes)} dias`;
                else if (row.dias_restantes === 0) statusPrazo = `Vence Hoje`;

                worksheet.addRow({
                    nome: row.nome,
                    patrimonio: row.patrimonio || 'S/P',
                    setor_nome: row.setor_nome || 'Não definido',
                    tipo_nome: row.tipo_nome,
                    periodicidade: `${row.periodicidade_preventiva} dias`,
                    ultima: row.data_ultima_preventiva ? new Date(row.data_ultima_preventiva).toLocaleDateString('pt-BR') : 'Pendente',
                    vencimento: row.data_vencimento ? new Date(row.data_vencimento).toLocaleDateString('pt-BR') : '---',
                    status_prazo: statusPrazo
                });
            });

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', `attachment; filename=cronograma_preventivas_pmoc_${new Date().toISOString().slice(0, 10)}.xlsx`);

            await workbook.xlsx.write(res);
            res.end();
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// EXPORTAR ESTRUTURA DE SETORES E ORGANOGRAMA (.XLSX)
app.get('/api/relatorios/exportar/setores', permitirApenas(['admin', 'coordenador']), async (req, res) => {
    try {
        const sql = `
            WITH RECURSIVE ArvoreSetores AS (
                SELECT id, setor_pai_id, nome, CAST(nome AS CHAR(1000)) as caminho, 1 as nivel
                FROM setores
                WHERE setor_pai_id IS NULL OR setor_pai_id = 0
                
                UNION ALL
                
                SELECT filho.id, filho.setor_pai_id, filho.nome, CONCAT(pai.caminho, ' > ', filho.nome), pai.nivel + 1
                FROM setores filho
                INNER JOIN ArvoreSetores pai ON filho.setor_pai_id = pai.id
            )
            SELECT id, nome, caminho, nivel
            FROM ArvoreSetores
            ORDER BY caminho ASC;
        `;

        db.query(sql, async (err, results) => {
            if (err) return res.status(500).json({ error: err.message });

            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Setores e Localizações');

            worksheet.columns = [
                { header: 'ID', key: 'id', width: 8 },
                { header: 'Nome da Sala / Local', key: 'nome', width: 28 },
                { header: 'Árvore Completa de Localização', key: 'caminho', width: 45 },
                { header: 'Nível Hierárquico', key: 'nivel', width: 18 }
            ];

            worksheet.getRow(1).eachCell((cell) => {
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
            });

            results.forEach(row => {
                worksheet.addRow({
                    id: row.id,
                    nome: row.nome,
                    caminho: row.caminho,
                    nivel: row.nivel === 1 ? 'Prédio / Principal' : `Nível ${row.nivel} (Subsetor)`
                });
            });

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', `attachment; filename=estrutura_setores_${new Date().toISOString().slice(0, 10)}.xlsx`);

            await workbook.xlsx.write(res);
            res.end();
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// EXPORTAR SOLICITAÇÕES DE COMPRA (.XLSX)
app.get('/api/relatorios/exportar/solicitacoes-compra', permitirApenas(['admin', 'coordenador', 'tecnico']), async (req, res) => {
    try {
        const query = `
            SELECT 
                sc.id,
                sc.data_solicitacao,
                u.nome AS solicitante_nome,
                s.nome AS setor_nome,
                f.nome_fantasia AS fornecedor_nome,
                e.nome AS equipamento_nome,
                sc.urgencia,
                sc.status,
                sc.motivo,
                (SELECT COUNT(*) FROM solicitacoes_compra_itens sci WHERE sci.solicitacao_id = sc.id) AS total_itens,
                (SELECT IFNULL(SUM(sci.quantidade * sci.valor_estimado), 0) FROM solicitacoes_compra_itens sci WHERE sci.solicitacao_id = sc.id) AS valor_total_estimado
            FROM solicitacoes_compra sc
            LEFT JOIN usuarios u ON sc.solicitante_id = u.id
            LEFT JOIN setores s ON sc.setor_id = s.id
            LEFT JOIN fornecedores f ON sc.fornecedor_id = f.id
            LEFT JOIN equipamentos e ON sc.equipamento_id = e.id
            ORDER BY sc.id DESC
        `;

        db.query(query, async (err, results) => {
            if (err) return res.status(500).json({ error: err.message });

            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Solicitações de Compra');

            worksheet.columns = [
                { header: 'Nº Pedido', key: 'id', width: 12 },
                { header: 'Data', key: 'data_solicitacao', width: 15 },
                { header: 'Solicitante', key: 'solicitante_nome', width: 25 },
                { header: 'Setor Alvo', key: 'setor_nome', width: 22 },
                { header: 'Fornecedor Sugerido', key: 'fornecedor_nome', width: 28 },
                { header: 'Ativo Vinculado', key: 'equipamento_nome', width: 25 },
                { header: 'Urgência', key: 'urgencia', width: 14 },
                { header: 'Status Atual', key: 'status', width: 16 },
                { header: 'Qtd Itens', key: 'total_itens', width: 12 },
                { header: 'Valor Total Estimado (R$)', key: 'valor_total_estimado', width: 25 },
                { header: 'Motivo / Justificativa', key: 'motivo', width: 45 }
            ];

            worksheet.getRow(1).eachCell((cell) => {
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
            });

            results.forEach(row => {
                worksheet.addRow({
                    id: `#${row.id}`,
                    data_solicitacao: row.data_solicitacao ? new Date(row.data_solicitacao).toLocaleDateString('pt-BR') : '',
                    solicitante_nome: row.solicitante_nome || 'Não informado',
                    setor_nome: row.setor_nome || 'Geral',
                    fornecedor_nome: row.fornecedor_nome || 'A definir / Cotação',
                    equipamento_nome: row.equipamento_nome || 'Nenhum',
                    urgencia: row.urgencia,
                    status: row.status,
                    total_itens: Number(row.total_itens || 0),
                    valor_total_estimado: Number(row.valor_total_estimado || 0).toFixed(2),
                    motivo: row.motivo
                });
            });

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', `attachment; filename=requisicoes_compras_${new Date().toISOString().slice(0, 10)}.xlsx`);

            await workbook.xlsx.write(res);
            res.end();
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// EXPORTAR RELATÓRIO DE NOTAS FISCAIS E CONTAS (.XLSX)
app.get('/api/relatorios/exportar/notas-fiscais', permitirApenas(['admin', 'coordenador']), async (req, res) => {
    try {
        const query = `
            SELECT 
                nf.id,
                nf.numero_nf,
                nf.serie,
                f.nome_fantasia AS fornecedor_nome,
                nf.data_emissao,
                nf.data_recebimento,
                nf.valor_total,
                (SELECT COUNT(*) FROM boletos b WHERE b.nota_fiscal_id = nf.id) AS total_boletos,
                (SELECT COUNT(*) FROM boletos b WHERE b.nota_fiscal_id = nf.id AND b.status_pagamento = 'Pendente' AND b.data_vencimento < CURDATE()) AS boletos_atrasados,
                (SELECT COUNT(*) FROM boletos b WHERE b.nota_fiscal_id = nf.id AND b.status_pagamento = 'Pendente' AND b.data_vencimento BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 5 DAY)) AS boletos_vencendo_breve
            FROM notas_fiscais nf
            LEFT JOIN fornecedores f ON nf.fornecedor_id = f.id
            ORDER BY nf.data_emissao DESC
        `;

        db.query(query, async (err, results) => {
            if (err) return res.status(500).json({ error: err.message });

            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Notas Fiscais');

            worksheet.columns = [
                { header: 'Nº NF', key: 'numero_nf', width: 14 },
                { header: 'Série', key: 'serie', width: 10 },
                { header: 'Fornecedor', key: 'fornecedor_nome', width: 30 },
                { header: 'Data Emissão', key: 'data_emissao', width: 15 },
                { header: 'Data Recebimento', key: 'data_recebimento', width: 18 },
                { header: 'Valor Total (R$)', key: 'valor_total', width: 20 },
                { header: 'Total Boletos', key: 'total_boletos', width: 14 },
                { header: 'Situação Financeira', key: 'situacao', width: 24 }
            ];

            worksheet.getRow(1).eachCell((cell) => {
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
            });

            results.forEach(row => {
                let situacao = 'Em Dia / Quitado';
                if (Number(row.total_boletos) === 0) situacao = 'Sem Boletos';
                else if (Number(row.boletos_atrasados) > 0) situacao = `🚨 ${row.boletos_atrasados} Atrasado(s)`;
                else if (Number(row.boletos_vencendo_breve) > 0) situacao = `⏳ Vencendo em breve`;

                worksheet.addRow({
                    numero_nf: row.numero_nf,
                    serie: row.serie || 'Única',
                    fornecedor_nome: row.fornecedor_nome || 'Não informado',
                    data_emissao: row.data_emissao ? new Date(row.data_emissao).toLocaleDateString('pt-BR') : '',
                    data_recebimento: row.data_recebimento ? new Date(row.data_recebimento).toLocaleDateString('pt-BR') : '',
                    valor_total: Number(row.valor_total || 0).toFixed(2),
                    total_boletos: Number(row.total_boletos || 0),
                    situacao: situacao
                });
            });

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', `attachment; filename=relatorio_notas_fiscais_${new Date().toISOString().slice(0, 10)}.xlsx`);

            await workbook.xlsx.write(res);
            res.end();
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// EXPORTAR RELATÓRIO DE FORNECEDORES (.XLSX)
app.get('/api/relatorios/exportar/fornecedores', permitirApenas(['admin', 'coordenador']), async (req, res) => {
    try {
        const query = `
            SELECT 
                f.id,
                f.nome_fantasia,
                f.razao_social,
                f.cnpj,
                f.especialidade,
                f.contato,
                f.telefone,
                f.email,
                f.status,
                IF(f.contrato_url IS NOT NULL AND f.contrato_url != '', 'Possui Contrato Anexado', 'Sem Contrato') AS situacao_contrato
            FROM fornecedores f
            ORDER BY f.nome_fantasia ASC
        `;

        db.query(query, async (err, results) => {
            if (err) return res.status(500).json({ error: err.message });

            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Fornecedores Cadastrados');

            worksheet.columns = [
                { header: 'ID', key: 'id', width: 8 },
                { header: 'Nome Fantasia', key: 'nome_fantasia', width: 30 },
                { header: 'Razão Social', key: 'razao_social', width: 35 },
                { header: 'CNPJ', key: 'cnpj', width: 22 },
                { header: 'Especialidade / Ramo', key: 'especialidade', width: 25 },
                { header: 'Representante', key: 'contato', width: 22 },
                { header: 'Telefone', key: 'telefone', width: 18 },
                { header: 'E-mail', key: 'email', width: 30 },
                { header: 'Status', key: 'status', width: 14 },
                { header: 'Contrato', key: 'situacao_contrato', width: 25 }
            ];

            worksheet.getRow(1).eachCell((cell) => {
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
            });

            results.forEach(row => {
                worksheet.addRow({
                    id: `#${row.id}`,
                    nome_fantasia: row.nome_fantasia,
                    razao_social: row.razao_social || 'Não informada',
                    cnpj: row.cnpj || 'SEM CNPJ',
                    especialidade: row.especialidade || 'Geral',
                    contato: row.contato || '---',
                    telefone: row.telefone || '---',
                    email: row.email || '---',
                    status: row.status || 'Ativo',
                    situacao_contrato: row.situacao_contrato
                });
            });

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', `attachment; filename=relatorio_fornecedores_${new Date().toISOString().slice(0, 10)}.xlsx`);

            await workbook.xlsx.write(res);
            res.end();
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// EXPORTAR CRONOGRAMA DE FILTROS E REFIS (.XLSX)
app.get('/api/relatorios/exportar/filtros', permitirApenas(['admin', 'coordenador', 'tecnico']), async (req, res) => {
    try {
        const query = `
            SELECT 
                f.id,
                f.nome,
                s.nome AS setor_nome,
                e.nome AS equipamento_nome,
                e.patrimonio AS equipamento_patrimonio,
                f.modelo_refil,
                f.periodicidade_meses,
                f.data_ultima_troca,
                DATE_ADD(f.data_ultima_troca, INTERVAL f.periodicidade_meses MONTH) AS data_vencimento,
                DATEDIFF(DATE_ADD(f.data_ultima_troca, INTERVAL f.periodicidade_meses MONTH), CURDATE()) AS dias_restantes
            FROM filtros_agua f
            LEFT JOIN setores s ON f.setor_id = s.id
            LEFT JOIN equipamentos e ON f.equipamento_id = e.id
            ORDER BY dias_restantes ASC
        `;

        db.query(query, async (err, results) => {
            if (err) return res.status(500).json({ error: err.message });

            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Cronograma Filtros');

            worksheet.columns = [
                { header: 'Ponto / Identificação', key: 'nome', width: 30 },
                { header: 'Setor / Localização', key: 'setor_nome', width: 25 },
                { header: 'Ativo Vinculado', key: 'equipamento', width: 30 },
                { header: 'Modelo do Refil', key: 'modelo_refil', width: 24 },
                { header: 'Periodicidade (Meses)', key: 'periodicidade', width: 20 },
                { header: 'Última Troca', key: 'ultima_troca', width: 16 },
                { header: 'Próximo Vencimento', key: 'vencimento', width: 20 },
                { header: 'Situação Operacional', key: 'situacao', width: 25 }
            ];

            worksheet.getRow(1).eachCell((cell) => {
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0284C7' } };
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
            });

            results.forEach(row => {
                let situacao = `Restam ${row.dias_restantes} dias`;
                if (row.dias_restantes < 0) situacao = `🚨 Vencido há ${Math.abs(row.dias_restantes)} dias`;
                else if (row.dias_restantes === 0) situacao = `⚠️ Vence Hoje`;

                const equipTexto = row.equipamento_nome 
                    ? `${row.equipamento_nome} (PAT: ${row.equipamento_patrimonio || 'S/P'})` 
                    : 'Ponto Avulso / Parede';

                worksheet.addRow({
                    nome: row.nome,
                    setor_nome: row.setor_nome || 'Geral',
                    equipamento: equipTexto,
                    modelo_refil: row.modelo_refil || 'Padrão',
                    periodicidade: `${row.periodicidade_meses} meses`,
                    ultima_troca: row.data_ultima_troca ? new Date(row.data_ultima_troca).toLocaleDateString('pt-BR') : '---',
                    vencimento: row.data_vencimento ? new Date(row.data_vencimento).toLocaleDateString('pt-BR') : '---',
                    situacao: situacao
                });
            });

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', `attachment; filename=cronograma_filtros_agua_${new Date().toISOString().slice(0, 10)}.xlsx`);

            await workbook.xlsx.write(res);
            res.end();
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// -------------------------------------------------------------------------
// LOGÍSTICA / AUXILIARES
// -------------------------------------------------------------------------
app.get('/api/setores', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const query = `
        WITH RECURSIVE ArvoreSetores AS (
            SELECT id, setor_pai_id, nome, CAST(nome AS CHAR(1000)) as caminho
            FROM setores
            WHERE setor_pai_id IS NULL OR setor_pai_id = 0
            
            UNION ALL
            
            SELECT filho.id, filho.setor_pai_id, filho.nome, CONCAT(pai.caminho, ' > ', filho.nome)
            FROM setores filho
            INNER JOIN ArvoreSetores pai ON filho.setor_pai_id = pai.id
        )
        SELECT id, setor_pai_id, caminho as nome
        FROM ArvoreSetores
        ORDER BY caminho ASC;
    `;
    
    db.query(query, (err, result) => {
        if (err) return res.status(500).json(err);
        res.json(result);
    });
});

app.post('/api/setores', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { nome, setor_pai_id } = req.body;
    
    if (!nome || nome.trim() === "") {
        return res.status(400).json({ error: "O nome do setor é obrigatório." });
    }

    const v_setor_pai = setor_pai_id && setor_pai_id !== "" ? Number(setor_pai_id) : null;
    const query = `INSERT INTO setores (nome, setor_pai_id) VALUES (?, ?)`;
    
    db.query(query, [nome.trim(), v_setor_pai], (err, result) => {
        if (err) {
            console.error("❌ Erro ao cadastrar setor:", err.message);
            return res.status(500).json({ error: err.message });
        }
        res.status(201).json({ message: "Setor cadastrado com sucesso!", id: result.insertId });
    });
});

// 🔍 NOVO: Obter dados de um setor específico para edição
app.get('/api/setores/:id', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;
    db.query("SELECT id, nome, setor_pai_id FROM setores WHERE id = ?", [id], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        if (results.length === 0) return res.status(404).json({ error: "Setor não encontrado." });
        res.json(results[0]);
    });
});

// ✏️ NOVO: Atualizar Setor (Nome e/ou Setor Pai)
app.put('/api/setores/:id', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;
    const { nome, setor_pai_id } = req.body;

    if (!nome || nome.trim() === "") {
        return res.status(400).json({ error: "O nome do setor é obrigatório." });
    }

    const v_setor_pai = setor_pai_id && setor_pai_id !== "" ? Number(setor_pai_id) : null;

    if (Number(id) === v_setor_pai) {
        return res.status(400).json({ error: "Um setor não pode ser pai de si mesmo." });
    }

    const query = "UPDATE setores SET nome = ?, setor_pai_id = ? WHERE id = ?";
    db.query(query, [nome.trim(), v_setor_pai, id], (err) => {
        if (err) {
            console.error("❌ Erro ao atualizar setor:", err.message);
            return res.status(500).json({ error: err.message });
        }
        res.json({ message: "Setor atualizado com sucesso! 🏢✏️" });
    });
});

// 🗑️ NOVO: Excluir Setor (Com validação de vínculos)
app.delete('/api/setores/:id', permitirApenas(['admin']), (req, res) => {
    const { id } = req.params;

    // 1. Verifica se há equipamentos vinculados
    db.query("SELECT COUNT(*) as total FROM equipamentos WHERE setor_id = ?", [id], (errEq, resEq) => {
        if (errEq) return res.status(500).json({ error: errEq.message });
        if (resEq[0].total > 0) {
            return res.status(400).json({ error: `Não é possível excluir! Existem ${resEq[0].total} equipamentos cadastrados neste setor.` });
        }

        // 2. Verifica se há subsetores filhos vinculados
        db.query("SELECT COUNT(*) as total FROM setores WHERE setor_pai_id = ?", [id], (errFilhos, resFilhos) => {
            if (errFilhos) return res.status(500).json({ error: errFilhos.message });
            if (resFilhos[0].total > 0) {
                return res.status(400).json({ error: `Não é possível excluir! Este setor possui ${resFilhos[0].total} subsetores/salas vinculados a ele.` });
            }

            // 3. Executa a exclusão
            db.query("DELETE FROM setores WHERE id = ?", [id], (errDel) => {
                if (errDel) return res.status(500).json({ error: errDel.message });
                res.json({ message: "Setor removido com sucesso! 🗑️" });
            });
        });
    });
});

// ALMOXARIFADO / ESTOQUE
app.get('/api/estoque', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const query = `
        SELECT id, nome, referencia, descricao, quantidade, valor_unitario, estoque_minimo, local_estoque_id 
        FROM itens_estoque 
        ORDER BY nome ASC
    `;
    db.query(query, (err, result) => {
        if (err) return res.status(500).json(err);
        res.json(result);
    });
});

app.post('/api/estoque', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { nome, descricao, quantidade, valor_unitario, estoque_minimo, num_nota, referencia, local_estoque_id } = req.body;
    
    const qtd = Number(quantidade) || 0;
    const valor = Number(valor_unitario) || 0.00;
    const min = Number(estoque_minimo) || 5;
    const ref_limpa = referencia && referencia.trim() !== "" ? referencia.trim() : null;
    const v_local_estoque_id = local_estoque_id && local_estoque_id !== "" && local_estoque_id !== "null" ? Number(local_estoque_id) : null;

    db.beginTransaction((err, conn) => {
        if (err) {
            console.error("Erro ao iniciar transação:", err);
            return res.status(500).json({ error: err.message });
        }

        const queryItem = `
            INSERT INTO itens_estoque (nome, referencia, descricao, quantidade, valor_unitario, estoque_minimo, data_cadastro, data_atualizacao, local_estoque_id) 
            VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW(), ?)
        `;
        
        conn.query(queryItem, [nome.trim(), ref_limpa, descricao || null, qtd, valor, min, v_local_estoque_id], (errItem, resultItem) => {
            if (errItem) {
                console.error("❌ Erro ao inserir na tabela principal de estoque:", errItem.message);
                return conn.rollback(() => { conn.release(); res.status(500).json({ error: errItem.message }); });
            }

            const novoItemId = resultItem.insertId;
            const queryHistorico = `
                INSERT INTO itens_estoque_entradas (item_id, quantidade, valor_unitario, num_nota, data_entrada)
                VALUES (?, ?, ?, ?, NOW())
            `;

            conn.query(queryHistorico, [novoItemId, qtd, valor, num_nota || null], (errHist) => {
                if (errHist) {
                    console.error("❌ Erro ao gravar histórico de entrada:", errHist.message);
                    return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHist.message }); });
                }

                conn.commit((errCommit) => {
                    if (errCommit) {
                        console.error("Erro no commit da transação:", errCommit.message);
                        return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                    }
                    conn.release();
                    res.status(201).json({ message: "Item e histórico registrados com sucesso!", id: novoItemId });
                });
            });
        });
    });
});

// 1. AJUSTE / BAIXA AVULSA DE INVENTÁRIO (PERDA, QUEBRA OU BALANÇO)
app.post('/api/estoque/:id/ajuste-inventario', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;
    const { nova_quantidade, motivo } = req.body;

    const qtdNova = Number(nova_quantidade);
    if (isNaN(qtdNova) || qtdNova < 0) {
        return res.status(400).json({ error: "Informe uma quantidade física válida (maior ou igual a zero)." });
    }

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        conn.query("SELECT nome, quantidade, valor_unitario FROM itens_estoque WHERE id = ? FOR UPDATE", [id], (errSel, rows) => {
            if (errSel || rows.length === 0) {
                return conn.rollback(() => { conn.release(); res.status(404).json({ error: "Item não encontrado." }); });
            }

            const atual = Number(rows[0].quantidade);
            const diferenca = qtdNova - atual;

            if (diferenca === 0) {
                conn.release();
                return res.json({ message: "Nenhuma alteração de saldo necessária." });
            }

            conn.query("UPDATE itens_estoque SET quantidade = ?, data_atualizacao = NOW() WHERE id = ?", [qtdNova, id], (errUp) => {
                if (errUp) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });

                const obsAjuste = `[AJUSTE INVENTÁRIO: ${atual} -> ${qtdNova} un.] ${motivo || 'Acerto de contagem física'}`;
                const sqlHist = `
                    INSERT INTO itens_estoque_entradas (item_id, quantidade, valor_unitario, num_nota, data_entrada)
                    VALUES (?, ?, ?, ?, NOW())
                `;
                conn.query(sqlHist, [id, diferenca, rows[0].valor_unitario || 0, obsAjuste.slice(0, 100)], (errHist) => {
                    if (errHist) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHist.message }); });

                    conn.commit((errCommit) => {
                        if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                        conn.release();
                        res.json({ message: `Saldo ajustado de ${atual} para ${qtdNova} un.!` });
                    });
                });
            });
        });
    });
});

// 2. EXCLUIR ITEM DE ESTOQUE (APENAS SE NÃO TIVER MOVIMENTAÇÕES)
app.delete('/api/estoque/:id', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;

    const sqlCheck = `
        SELECT 
            (SELECT COUNT(*) FROM chamados_itens WHERE item_id = ?) AS usos_os,
            (SELECT COUNT(*) FROM itens_estoque_entradas WHERE item_id = ?) AS entradas
    `;
    db.query(sqlCheck, [id, id], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });

        const totalMovs = (rows[0]?.usos_os || 0) + (rows[0]?.entradas || 0);
        if (totalMovs > 1) {
            return res.status(400).json({ error: "Este insumo já possui histórico de entradas ou uso em OS e não pode ser excluído." });
        }

        db.query("DELETE FROM itens_estoque_entradas WHERE item_id = ?", [id], () => {
            db.query("DELETE FROM itens_estoque WHERE id = ?", [id], (errDel) => {
                if (errDel) return res.status(500).json({ error: errDel.message });
                res.json({ message: "Insumo removido do cadastro!" });
            });
        });
    });
});

// -------------------------------------------------------------------------
// HELPER DE GOVERNANÇA: VALIDAÇÃO DE TETO ORÇAMENTÁRIO (TRAVA 2)
// -------------------------------------------------------------------------
const TOLERANCIA_ORCAMENTO_PERCENTUAL = 0.10; // 10% acima do estimado exige nível 'admin'

function validarAlcadaOrcamentaria(nivelUsuario, valorEstimado, valorReal) {
    const est = Number(valorEstimado || 0);
    const real = Number(valorReal || 0);
    if (est <= 0 || real <= 0) return { permitido: true };

    const teto = est * (1 + TOLERANCIA_ORCAMENTO_PERCENTUAL);
    if (real > teto && String(nivelUsuario || '').toLowerCase().trim() !== 'admin') {
        return {
            permitido: false,
            mensagem: `Bloqueio de Alçada (Trava Orçamentária): O valor real (R$ ${real.toFixed(2)}) ultrapassa em mais de 10% o valor estimado aprovado (R$ ${est.toFixed(2)} | Teto: R$ ${teto.toFixed(2)}). Solicite liberação de um Administrador.`
        };
    }
    return { permitido: true };
}

// -------------------------------------------------------------------------
// NOTAS FISCAIS E BOLETOS (LISTAGEM, VÍNCULO MÚLTIPLO OC/LOTE E MEIO PAGTO)
// -------------------------------------------------------------------------

// 0. Buscar itens consolidados de múltiplas Solicitações de Compra ou de um Lote (para importar na NF)
app.get('/api/solicitacoes-compra/itens-para-nf', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const idsParam = String(req.query.ids || '');
    const loteParam = String(req.query.lote || '').trim();

    const ids = idsParam
        .split(',')
        .map(v => Number(v.trim()))
        .filter(n => !isNaN(n) && n > 0);

    if (ids.length === 0 && !loteParam) {
        return res.json([]);
    }

    const whereClause = ids.length > 0 ? 'sci.solicitacao_id IN (?)' : 'sc.lote_compra_codigo = ?';
    const queryParam = ids.length > 0 ? [ids] : [loteParam];

    const sql = `
        SELECT 
            sci.id AS sc_item_id,
            sci.solicitacao_id,
            sci.insumo_id,
            sci.descricao,
            sci.quantidade,
            sci.valor_estimado,
            sc.chamado_id,
            sc.fornecedor_id,
            sc.forma_pagamento_id,
            sc.parcelas,
            sc.lote_compra_codigo,
            COALESCE(sc.setor_id, c.setor_id, e_sc.setor_id, e_ch.setor_id) AS setor_id_resolvido,
            COALESCE(sc.equipamento_id, c.equipamento_id) AS equipamento_id_resolvido,
            CONCAT_WS(' > ', sav.nome, sp.nome, s.nome) AS setor_destino,
            ie.nome AS insumo_nome,
            ie.referencia AS insumo_referencia,
            ie.local_estoque_id
        FROM solicitacoes_compra_itens sci
        JOIN solicitacoes_compra sc ON sci.solicitacao_id = sc.id
        LEFT JOIN chamados c ON sc.chamado_id = c.id
        LEFT JOIN equipamentos e_sc ON sc.equipamento_id = e_sc.id
        LEFT JOIN equipamentos e_ch ON c.equipamento_id = e_ch.id
        LEFT JOIN setores s ON COALESCE(sc.setor_id, c.setor_id, e_sc.setor_id, e_ch.setor_id) = s.id
        LEFT JOIN setores sp ON s.setor_pai_id = sp.id
        LEFT JOIN setores sav ON sp.setor_pai_id = sav.id
        LEFT JOIN itens_estoque ie ON sci.insumo_id = ie.id
        WHERE ${whereClause}
        ORDER BY sci.solicitacao_id ASC, sci.id ASC
    `;

    db.query(sql, queryParam, (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows || []);
    });
});

// 1. Listagem principal com contadores, múltiplas OCs/OSs vinculadas e meio de pagamento
app.get('/api/notas-fiscais', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const query = `
        SELECT 
            nf.*, 
            f.nome_fantasia AS fornecedor_nome,
            fp.nome AS forma_pagamento_nome,
            fp.tipo AS forma_pagamento_tipo,
            fp.ultimos_digitos AS forma_pagamento_digitos,
            COALESCE(nf.solicitacao_compra_id, sc.id) AS solicitacao_compra_id,
            COALESCE(nf.chamado_id, sc.chamado_id) AS os_vinculada_id,
            (SELECT GROUP_CONCAT(DISTINCT nfs.solicitacao_compra_id ORDER BY nfs.solicitacao_compra_id SEPARATOR ',')
             FROM notas_fiscais_solicitacoes nfs WHERE nfs.nota_fiscal_id = nf.id) AS solicitacoes_vinculadas_ids,
            (SELECT GROUP_CONCAT(DISTINCT sc_all.chamado_id ORDER BY sc_all.chamado_id SEPARATOR ',')
             FROM notas_fiscais_solicitacoes nfs2
             JOIN solicitacoes_compra sc_all ON nfs2.solicitacao_compra_id = sc_all.id
             WHERE nfs2.nota_fiscal_id = nf.id AND sc_all.chamado_id IS NOT NULL) AS oss_vinculadas_ids,
            c.titulo AS os_titulo,
            COALESCE(s.nome, s_sc.nome) AS setor_nome,
            COALESCE(e.nome, e_sc.nome) AS equipamento_nome,
            COALESCE(e.patrimonio, e_sc.patrimonio) AS equipamento_patrimonio,
            COALESCE(oe_nf.codigo_orcamento, oe.codigo_orcamento) AS codigo_orcamento,
            COUNT(DISTINCT b.id) AS total_boletos,
            SUM(CASE WHEN b.status_pagamento != 'Pago' AND b.data_vencimento < CURDATE() THEN 1 ELSE 0 END) AS boletos_atrasados,
            SUM(CASE WHEN b.status_pagamento != 'Pago' AND b.data_vencimento BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 5 DAY) THEN 1 ELSE 0 END) AS boletos_vencendo_breve,
            MIN(CASE WHEN b.status_pagamento != 'Pago' THEN b.data_vencimento ELSE NULL END) AS proximo_vencimento
        FROM notas_fiscais nf
        JOIN fornecedores f ON nf.fornecedor_id = f.id
        LEFT JOIN formas_pagamento fp ON nf.forma_pagamento_id = fp.id
        LEFT JOIN solicitacoes_compra sc ON COALESCE(nf.solicitacao_compra_id, (SELECT id FROM solicitacoes_compra WHERE nota_fiscal_id = nf.id LIMIT 1)) = sc.id
        LEFT JOIN chamados c ON COALESCE(nf.chamado_id, sc.chamado_id) = c.id
        LEFT JOIN setores s ON nf.setor_id = s.id
        LEFT JOIN setores s_sc ON sc.setor_id = s_sc.id
        LEFT JOIN equipamentos e ON nf.equipamento_id = e.id
        LEFT JOIN equipamentos e_sc ON sc.equipamento_id = e_sc.id
        LEFT JOIN orcamentos_externos oe_nf ON nf.orcamento_externo_id = oe_nf.id
        LEFT JOIN orcamentos_externos oe ON sc.orcamento_externo_id = oe.id
        LEFT JOIN boletos b ON b.nota_fiscal_id = nf.id
        GROUP BY nf.id
        ORDER BY boletos_atrasados DESC, boletos_vencendo_breve DESC, nf.data_emissao DESC, nf.id DESC
    `;
    db.query(query, (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result || []);
    });
});

// 2. Consulta de duplicatas/boletos de uma nota específica
app.get('/api/notas-fiscais/:id/boletos', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;
    const query = `
        SELECT b.*, fp.nome AS forma_pagamento_nome, fp.tipo AS forma_pagamento_tipo
        FROM boletos b
        LEFT JOIN formas_pagamento fp ON b.forma_pagamento_id = fp.id
        WHERE b.nota_fiscal_id = ?
        ORDER BY b.data_vencimento ASC
    `;
    db.query(query, [id], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result || []);
    });
});

// 3. Cadastro completo: Nota Fiscal, Múltiplas OCs/Lote, Orçamento, OS/Setor/Ativo, Pagamento, Itens e Boletos (COM TRAVA 1)
app.post('/api/notas-fiscais', permitirApenas(['admin', 'coordenador']), uploadDocumento.fields([
    { name: 'xml', maxCount: 1 },
    { name: 'danfe', maxCount: 1 }
]), (req, res) => {
    const {
        numero_nf, serie, chave_acesso, fornecedor_id,
        data_emissao, data_recebimento, valor_total, descricao,
        status, itens, boletos,
        solicitacao_compra_id, solicitacoes_compra_ids, lote_compra_codigo,
        orcamento_externo_id, chamado_id, setor_id, equipamento_id,
        forma_pagamento_id, parcelas, dar_entrada_estoque
    } = req.body;

    // Monta lista consolidada de OCs vinculadas (suporta tanto lista múltipla quanto ID único legado)
    let listaScIds = [];
    if (solicitacoes_compra_ids) {
        try {
            const parsed = typeof solicitacoes_compra_ids === 'string'
                ? JSON.parse(solicitacoes_compra_ids)
                : solicitacoes_compra_ids;
            if (Array.isArray(parsed)) {
                listaScIds = parsed.map(Number).filter(n => !isNaN(n) && n > 0);
            }
        } catch { listaScIds = []; }
    }
    if (listaScIds.length === 0 && solicitacao_compra_id && solicitacao_compra_id !== "" && solicitacao_compra_id !== "null") {
        const unico = Number(solicitacao_compra_id);
        if (!isNaN(unico) && unico > 0) listaScIds = [unico];
    }

    const v_solicitacao = listaScIds.length > 0 ? listaScIds[0] : null;
    const v_lote = lote_compra_codigo && lote_compra_codigo.trim() !== "" ? lote_compra_codigo.trim() : null;
    const v_orcamento = orcamento_externo_id && orcamento_externo_id !== "" && orcamento_externo_id !== "null" ? Number(orcamento_externo_id) : null;
    const v_chamado = chamado_id && chamado_id !== "" && chamado_id !== "null" ? Number(chamado_id) : null;
    const v_setor = setor_id && setor_id !== "" && setor_id !== "null" ? Number(setor_id) : null;
    const v_equip = equipamento_id && equipamento_id !== "" && equipamento_id !== "null" ? Number(equipamento_id) : null;
    const v_fp = forma_pagamento_id && forma_pagamento_id !== "" && forma_pagamento_id !== "null" ? Number(forma_pagamento_id) : null;
    const v_parcelas = parcelas ? Math.max(1, Number(parcelas)) : 1;
    const v_valor = valor_total !== undefined && valor_total !== null && valor_total !== '' ? Number(valor_total) : 0.00;
    const deveCreditarEstoque = dar_entrada_estoque === true || dar_entrada_estoque === 'true' || dar_entrada_estoque === '1';

    const url_xml = req.files && req.files['xml'] && req.files['xml'][0] ? `/uploads/${req.files['xml'][0].filename}` : null;
    const url_danfe = req.files && req.files['danfe'] && req.files['danfe'][0] ? `/uploads/${req.files['danfe'][0].filename}` : null;

    let listaItens = [];
    if (itens) {
        try { listaItens = typeof itens === 'string' ? JSON.parse(itens) : itens; } catch { listaItens = []; }
    }

    let listaBoletos = [];
    if (boletos) {
        try { listaBoletos = typeof boletos === 'string' ? JSON.parse(boletos) : boletos; } catch { listaBoletos = []; }
    }

    db.beginTransaction(async (err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        try {
            const pConn = conn.promise();

            // TRAVA 1: Verifica se já existe obrigação financeira gerada no Cartão de Crédito
            let cobertaPorCartao = Boolean(v_lote);
            if (!cobertaPorCartao && listaScIds.length > 0) {
                const [rowsCartao] = await pConn.query(
                    `SELECT COUNT(*) AS qtd FROM cartao_parcelas WHERE solicitacao_compra_id IN (?)`,
                    [listaScIds]
                );
                if (Number(rowsCartao[0]?.qtd || 0) > 0) cobertaPorCartao = true;
            }
            if (!cobertaPorCartao && v_fp) {
                const [rowsTipoFp] = await pConn.query(`SELECT tipo FROM formas_pagamento WHERE id = ?`, [v_fp]);
                if (rowsTipoFp[0]?.tipo === 'Cartão de Crédito') cobertaPorCartao = true;
            }

            const statusFinalNF = cobertaPorCartao ? 'Cobertura Cartão' : (status || 'Pendente');
            if (cobertaPorCartao) {
                listaBoletos = [];
            }

            const queryNF = `
                INSERT INTO notas_fiscais 
                (numero_nf, serie, chave_acesso, fornecedor_id, solicitacao_compra_id, lote_compra_codigo, orcamento_externo_id, chamado_id, setor_id, equipamento_id, data_emissao, data_recebimento, valor_total, forma_pagamento_id, parcelas, descricao, status, url_xml, url_danfe)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `;
            const [resultNF] = await pConn.query(queryNF, [
                numero_nf,
                serie || null,
                chave_acesso || null,
                Number(fornecedor_id),
                v_solicitacao,
                v_lote,
                v_orcamento,
                v_chamado,
                v_setor,
                v_equip,
                data_emissao,
                data_recebimento || null,
                v_valor,
                v_fp,
                v_parcelas,
                descricao || null,
                statusFinalNF,
                url_xml,
                url_danfe
            ]);

            const notaFiscalId = resultNF.insertId;

            // Passo 1: Atualiza múltiplas OCs, Orçamento Externo, OSs envolvidas e Prontuário
            if (listaScIds.length > 0) {
                const valuesVinculo = listaScIds.map(scId => [notaFiscalId, scId]);
                await pConn.query(
                    'INSERT IGNORE INTO notas_fiscais_solicitacoes (nota_fiscal_id, solicitacao_compra_id) VALUES ?',
                    [valuesVinculo]
                );

                await pConn.query(
                    `UPDATE solicitacoes_compra 
                     SET status = 'Entregue',
                         nota_fiscal_id = ?,
                         nota_fiscal_numero = ?,
                         valor_real = IF(? = 1 AND ? > 0 AND COALESCE(valor_real, 0) = 0, ?, valor_real),
                         forma_pagamento_id = COALESCE(?, forma_pagamento_id)
                     WHERE id IN (?)`,
                    [notaFiscalId, numero_nf, listaScIds.length, v_valor, v_valor, v_fp, listaScIds]
                );

                const [rowsOs] = await pConn.query(
                    `SELECT DISTINCT id, chamado_id FROM solicitacoes_compra WHERE id IN (?) AND chamado_id IS NOT NULL`,
                    [listaScIds]
                );
                for (const r of (rowsOs || [])) {
                    const msgLog = `[🧾 VÍNCULO FISCAL] Nota Fiscal #${numero_nf} lançada (${statusFinalNF}) faturando a OC #${r.id}.`;
                    await pConn.query(
                        `INSERT INTO chamados_historico (chamado_id, tecnico_nome, texto_historico, status_momento, data_registro)
                         VALUES (?, 'Fiscal / Compras', ?, 'Em Atendimento', NOW())`,
                        [r.chamado_id, msgLog]
                    );
                }
            }

            if (v_orcamento) {
                await pConn.query(
                    `UPDATE orcamentos_externos SET nota_fiscal_id = ?, nota_fiscal_numero = ? WHERE id = ?`,
                    [notaFiscalId, numero_nf, v_orcamento]
                );
            }

            if (v_chamado) {
                await pConn.query(
                    `UPDATE chamados 
                     SET custo_servico = GREATEST(COALESCE(custo_servico, 0), ?),
                         fornecedor_id = COALESCE(?, fornecedor_id),
                         nf_referencia = ?
                     WHERE id = ?`,
                    [v_valor, Number(fornecedor_id), numero_nf, v_chamado]
                );
                const msgLog = `[🧾 VÍNCULO FISCAL] Nota Fiscal #${numero_nf} lançada (${statusFinalNF}) no valor de R$ ${v_valor.toFixed(2)}.`;
                await pConn.query(
                    `INSERT INTO chamados_historico (chamado_id, tecnico_nome, texto_historico, status_momento, data_registro)
                     VALUES (?, 'Fiscal / Compras', ?, 'Em Atendimento', NOW())`,
                    [v_chamado, msgLog]
                );
            }

            if (v_equip && v_valor > 0) {
                const logEquip = `[🧾 CUSTO FISCAL APROPRIADO] Nota Fiscal #${numero_nf} vinculada ao ativo (R$ ${v_valor.toFixed(2)}).`;
                await pConn.query(
                    `INSERT INTO equipamentos_historico (equipamento_id, status_anterior, status_novo, descricao_log, tecnico_nome, data_movimentacao)
                     VALUES (?, 'Ativo', 'Ativo', ?, 'Fiscal / Compras', NOW())`,
                    [v_equip, logEquip]
                );
            }

            // Passo 2: Gravação de Boletos em Lote (somente se não for Cobertura Cartão)
            if (Array.isArray(listaBoletos) && listaBoletos.length > 0) {
                const valoresBoletos = listaBoletos.map(b => [
                    notaFiscalId,
                    v_fp,
                    b.parcela || '1/1',
                    b.codigo_barras || null,
                    b.linha_digitavel || null,
                    Number(b.valor_boleto || 0),
                    b.data_vencimento,
                    null
                ]);

                await pConn.query(
                    `INSERT INTO boletos (nota_fiscal_id, forma_pagamento_id, parcela, codigo_barras, linha_digitavel, valor_boleto, data_vencimento, url_boleto_pdf) VALUES ?`,
                    [valoresBoletos]
                );
            }

            // Passo 3: Gravação dos Itens da Nota (e entrada no Estoque somente se deveCreditarEstoque === true)
            if (Array.isArray(listaItens) && listaItens.length > 0) {
                for (const item of listaItens) {
                    const qtd = Number(item.quantidade || 0);
                    const vUnit = Number(item.valor_unitario || 0);
                    const vTotalItem = Number((qtd * vUnit).toFixed(2));
                    const scOrigemId = item.solicitacao_compra_id ? Number(item.solicitacao_compra_id) : v_solicitacao;
                    const osOrigemId = item.chamado_id ? Number(item.chamado_id) : v_chamado;
                    const descItem = (item.nome || item.descricao || 'Item da Nota').trim();

                    if (qtd <= 0) continue;

                    let finalItemId = item.item_id ? Number(item.item_id) : null;

                    if (deveCreditarEstoque) {
                        if (finalItemId) {
                            await pConn.query(
                                `UPDATE itens_estoque 
                                 SET quantidade = quantidade + ?, 
                                     valor_unitario = IF(? > 0, ?, valor_unitario),
                                     data_atualizacao = NOW()
                                 WHERE id = ?`,
                                [qtd, vUnit, vUnit, finalItemId]
                            );
                        } else {
                            const refInsumo = item.referencia && item.referencia.trim() !== '' ? item.referencia.trim() : null;
                            const localEstoqueId = item.local_estoque_id ? Number(item.local_estoque_id) : null;
                            const [resIns] = await pConn.query(
                                `INSERT INTO itens_estoque (nome, referencia, quantidade, valor_unitario, local_estoque_id, data_cadastro, data_atualizacao)
                                 VALUES (?, ?, ?, ?, ?, NOW(), NOW())`,
                                [descItem, refInsumo, qtd, vUnit, localEstoqueId]
                            );
                            finalItemId = resIns.insertId;
                        }

                        await pConn.query(
                            `INSERT INTO itens_estoque_entradas (item_id, nota_fiscal_id, quantidade, valor_unitario, num_nota, data_entrada)
                             VALUES (?, ?, ?, ?, ?, NOW())`,
                            [finalItemId, notaFiscalId, qtd, vUnit, numero_nf]
                        );
                    }

                    await pConn.query(
                        `INSERT INTO notas_fiscais_itens 
                         (nota_fiscal_id, solicitacao_compra_id, chamado_id, item_id, descricao_item, quantidade, valor_unitario, valor_total_item)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                        [notaFiscalId, scOrigemId, osOrigemId, finalItemId, descItem, qtd, vUnit, vTotalItem]
                    );
                }
            }

            await pConn.commit();
            conn.release();

            return res.status(201).json({
                coberta_por_cartao: cobertaPorCartao,
                message: cobertaPorCartao
                    ? "Nota Fiscal salva como COBERTURA DE CARTÃO (boletos bloqueados para evitar duplicidade no caixa)! 💳🧾"
                    : deveCreditarEstoque
                    ? "Nota Fiscal, itens e entrada no estoque salvos com sucesso! 📦🧾"
                    : "Nota Fiscal e itens das OCs vinculados com sucesso (sem movimentar saldo de estoque)! 🧾✅",
                id: notaFiscalId
            });
        } catch (errTx) {
            await conn.promise().rollback();
            conn.release();
            return res.status(500).json({ error: errTx.message });
        }
    });
});

// 4. Atualizar dados, meio de pagamento e múltiplos vínculos de Nota Fiscal existente
app.put('/api/notas-fiscais/:id', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;
    const {
        numero_nf, serie, chave_acesso, fornecedor_id,
        data_emissao, data_recebimento, valor_total, descricao,
        status, solicitacao_compra_id, solicitacoes_compra_ids,
        lote_compra_codigo, orcamento_externo_id, chamado_id,
        setor_id, equipamento_id, forma_pagamento_id, parcelas
    } = req.body;

    let listaScIds = [];
    if (Array.isArray(solicitacoes_compra_ids)) {
        listaScIds = solicitacoes_compra_ids.map(Number).filter(n => !isNaN(n) && n > 0);
    } else if (typeof solicitacoes_compra_ids === 'string' && solicitacoes_compra_ids.trim() !== '') {
        try {
            const parsed = JSON.parse(solicitacoes_compra_ids);
            if (Array.isArray(parsed)) listaScIds = parsed.map(Number).filter(n => !isNaN(n) && n > 0);
        } catch {}
    }
    if (listaScIds.length === 0 && solicitacao_compra_id && solicitacao_compra_id !== "" && solicitacao_compra_id !== "null") {
        const unico = Number(solicitacao_compra_id);
        if (!isNaN(unico) && unico > 0) listaScIds = [unico];
    }

    const v_fornecedor = fornecedor_id ? Number(fornecedor_id) : null;
    const v_valor = valor_total !== undefined && valor_total !== null && valor_total !== '' ? Number(valor_total) : 0.00;
    const v_solicitacao = listaScIds.length > 0 ? listaScIds[0] : null;
    const v_lote = lote_compra_codigo && lote_compra_codigo.trim() !== "" ? lote_compra_codigo.trim() : null;
    const v_orcamento = orcamento_externo_id && orcamento_externo_id !== "" && orcamento_externo_id !== "null" ? Number(orcamento_externo_id) : null;
    const v_chamado = chamado_id && chamado_id !== "" && chamado_id !== "null" ? Number(chamado_id) : null;
    const v_setor = setor_id && setor_id !== "" && setor_id !== "null" ? Number(setor_id) : null;
    const v_equip = equipamento_id && equipamento_id !== "" && equipamento_id !== "null" ? Number(equipamento_id) : null;
    const v_fp = forma_pagamento_id && forma_pagamento_id !== "" && forma_pagamento_id !== "null" ? Number(forma_pagamento_id) : null;
    const v_parcelas = parcelas ? Math.max(1, Number(parcelas)) : 1;

    db.beginTransaction(async (err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        try {
            const pConn = conn.promise();

            let cobertaPorCartao = Boolean(v_lote);
            if (!cobertaPorCartao && listaScIds.length > 0) {
                const [rowsCartao] = await pConn.query(
                    `SELECT COUNT(*) AS qtd FROM cartao_parcelas WHERE solicitacao_compra_id IN (?)`,
                    [listaScIds]
                );
                if (Number(rowsCartao[0]?.qtd || 0) > 0) cobertaPorCartao = true;
            }
            if (!cobertaPorCartao && v_fp) {
                const [rowsTipoFp] = await pConn.query(`SELECT tipo FROM formas_pagamento WHERE id = ?`, [v_fp]);
                if (rowsTipoFp[0]?.tipo === 'Cartão de Crédito') cobertaPorCartao = true;
            }

            const v_status = cobertaPorCartao ? 'Cobertura Cartão' : (status || 'Pendente');

            const queryUpdate = `
                UPDATE notas_fiscais 
                SET numero_nf = ?, 
                    serie = ?, 
                    chave_acesso = ?, 
                    fornecedor_id = ?, 
                    solicitacao_compra_id = ?,
                    lote_compra_codigo = ?,
                    orcamento_externo_id = ?,
                    chamado_id = ?,
                    setor_id = ?,
                    equipamento_id = ?,
                    data_emissao = ?, 
                    data_recebimento = ?, 
                    valor_total = ?, 
                    forma_pagamento_id = ?,
                    parcelas = ?,
                    status = ?,
                    descricao = ?
                WHERE id = ?
            `;
            const valuesUpdate = [
                numero_nf, serie || null, chave_acesso || null, v_fornecedor,
                v_solicitacao, v_lote, v_orcamento, v_chamado, v_setor, v_equip,
                data_emissao, data_recebimento || null, v_valor, v_fp, v_parcelas,
                v_status, descricao || null, id
            ];

            await pConn.query(queryUpdate, valuesUpdate);
            await pConn.query(`DELETE FROM notas_fiscais_solicitacoes WHERE nota_fiscal_id = ?`, [id]);
            await pConn.query(`UPDATE solicitacoes_compra SET nota_fiscal_id = NULL WHERE nota_fiscal_id = ?`, [id]);

            if (listaScIds.length > 0) {
                const valuesVinculo = listaScIds.map(scId => [Number(id), scId]);
                await pConn.query(
                    'INSERT IGNORE INTO notas_fiscais_solicitacoes (nota_fiscal_id, solicitacao_compra_id) VALUES ?',
                    [valuesVinculo]
                );
                await pConn.query(
                    `UPDATE solicitacoes_compra SET nota_fiscal_id = ?, nota_fiscal_numero = ?, status = 'Entregue', forma_pagamento_id = COALESCE(?, forma_pagamento_id) WHERE id IN (?)`,
                    [id, numero_nf, v_fp, listaScIds]
                );
            }

            if (v_orcamento) {
                await pConn.query(
                    `UPDATE orcamentos_externos SET nota_fiscal_id = ?, nota_fiscal_numero = ? WHERE id = ?`,
                    [id, numero_nf, v_orcamento]
                );
            }

            if (v_chamado) {
                await pConn.query(
                    `UPDATE chamados SET custo_servico = GREATEST(COALESCE(custo_servico, 0), ?), nf_referencia = ? WHERE id = ?`,
                    [v_valor, numero_nf, v_chamado]
                );
                const msgLog = `[🧾 VÍNCULO FISCAL ATUALIZADO] Nota Fiscal #${numero_nf} vinculada a esta OS. Status: ${v_status} | Valor: R$ ${v_valor.toFixed(2)}.`;
                await pConn.query(
                    `INSERT INTO chamados_historico (chamado_id, tecnico_nome, texto_historico, status_momento, data_registro)
                     VALUES (?, 'Sistema / Faturamento', ?, 'Em Atendimento', NOW())`,
                    [v_chamado, msgLog]
                );
            }

            await pConn.commit();
            conn.release();
            res.json({ message: "Nota Fiscal, meio de pagamento e vínculos atualizados com sucesso! 📝✅" });
        } catch (errTx) {
            await conn.promise().rollback();
            conn.release();
            res.status(500).json({ error: errTx.message });
        }
    });
});

// 5. Anexar / Atualizar DANFE e XML em nota já existente
app.patch('/api/notas-fiscais/:id/anexos', permitirApenas(['admin', 'coordenador']), uploadDocumento.fields([
    { name: 'xml', maxCount: 1 },
    { name: 'danfe', maxCount: 1 }
]), (req, res) => {
    const { id } = req.params;
    const url_xml = req.files?.['xml']?.[0] ? `/uploads/${req.files['xml'][0].filename}` : null;
    const url_danfe = req.files?.['danfe']?.[0] ? `/uploads/${req.files['danfe'][0].filename}` : null;

    if (!url_xml && !url_danfe) {
        return res.status(400).json({ error: "Nenhum arquivo enviado para anexo." });
    }

    const query = `
        UPDATE notas_fiscais 
        SET url_danfe = COALESCE(?, url_danfe),
            url_xml = COALESCE(?, url_xml)
        WHERE id = ?
    `;

    db.query(query, [url_danfe, url_xml, id], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        if (result.affectedRows === 0) return res.status(404).json({ error: "Nota Fiscal não encontrada." });
        res.json({ message: "Anexos vinculados à nota fiscal com sucesso! 📄✅", url_danfe, url_xml });
    });
});

// 6. Cadastrar boleto avulso na nota (COM TRAVA 1: BLOQUEIA SE NF FOR COBERTA POR CARTÃO)
app.post('/api/boletos', permitirApenas(['admin', 'coordenador']), uploadDocumento.single('boleto_pdf'), async (req, res) => {
    const { nota_fiscal_id, forma_pagamento_id, parcela, codigo_barras, linha_digitavel, valor_boleto, data_vencimento } = req.body;

    const nfIdNum = Number(nota_fiscal_id);
    const valorNum = Number(String(valor_boleto ?? '').replace(',', '.'));
    const fpNum = forma_pagamento_id && forma_pagamento_id !== '' && forma_pagamento_id !== 'null'
        ? Number(forma_pagamento_id)
        : null;

    if (!Number.isInteger(nfIdNum) || nfIdNum <= 0) {
        return res.status(400).json({ error: 'Nota fiscal inválida ao incluir boleto.' });
    }

    if (!Number.isFinite(valorNum) || valorNum <= 0) {
        return res.status(400).json({ error: 'Informe um valor de boleto válido maior que zero.' });
    }

    if (!data_vencimento) {
        return res.status(400).json({ error: 'Informe a data de vencimento do boleto.' });
    }

    try {
        const pPool = pool.promise();
        const [rowsNf] = await pPool.query(
            `SELECT nf.status, nf.lote_compra_codigo, fp.tipo AS fp_tipo,
                    (SELECT COUNT(*) FROM cartao_parcelas cp 
                     JOIN notas_fiscais_solicitacoes nfs ON nfs.solicitacao_compra_id = cp.solicitacao_compra_id 
                     WHERE nfs.nota_fiscal_id = nf.id) AS parcelas_cartao_vinculadas
             FROM notas_fiscais nf
             LEFT JOIN formas_pagamento fp ON nf.forma_pagamento_id = fp.id
             WHERE nf.id = ?`,
            [nfIdNum]
        );

        if (!rowsNf || rowsNf.length === 0) {
            return res.status(404).json({ error: 'Nota Fiscal não encontrada.' });
        }

        const nf = rowsNf[0];
        if (
            nf.status === 'Cobertura Cartão' ||
            Boolean(nf.lote_compra_codigo) ||
            nf.fp_tipo === 'Cartão de Crédito' ||
            Number(nf.parcelas_cartao_vinculadas || 0) > 0
        ) {
            return res.status(400).json({
                error: 'Bloqueio Contábil (Trava Anti-Duplicidade): Esta Nota Fiscal já está vinculada a uma compra no Cartão de Crédito. Não é permitido gerar boletos para não duplicar a saída no caixa.'
            });
        }

        const v_fp = fpNum !== null && Number.isInteger(fpNum) && fpNum > 0 ? fpNum : null;
        const url_boleto_pdf = req.file ? `/uploads/${req.file.filename}` : null;

        const [result] = await pPool.query(
            `INSERT INTO boletos (nota_fiscal_id, forma_pagamento_id, parcela, codigo_barras, linha_digitavel, valor_boleto, data_vencimento, url_boleto_pdf)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [nfIdNum, v_fp, parcela || '1/1', codigo_barras || null, linha_digitavel || null, valorNum, data_vencimento, url_boleto_pdf]
        );

        await pPool.query(`UPDATE notas_fiscais SET status = 'Pendente' WHERE id = ? AND status = 'Paga'`, [nfIdNum]);

        res.status(201).json({ message: 'Boleto anexado com sucesso!', id: result.insertId });
    } catch (err) {
        return res.status(500).json({ error: err.message });
    }
});

// 7. Baixar / Quitar boleto (COM TRAVA 4: SINCRONIZA STATUS DA NOTA FISCAL PARA 'Paga')
app.patch('/api/boletos/:id/pagar', permitirApenas(['admin', 'coordenador']), uploadDocumento.single('comprovante_pdf'), (req, res) => {
    const { id } = req.params;
    const { data_pagamento, forma_pagamento_id } = req.body;
    const url_comprovante_pdf = req.file ? `/uploads/${req.file.filename}` : null;
    const v_fp = forma_pagamento_id && forma_pagamento_id !== "" ? Number(forma_pagamento_id) : null;

    db.beginTransaction(async (err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        try {
            const pConn = conn.promise();
            const [rowsBoleto] = await pConn.query(`SELECT nota_fiscal_id FROM boletos WHERE id = ? FOR UPDATE`, [id]);
            if (!rowsBoleto || rowsBoleto.length === 0) {
                await pConn.rollback();
                conn.release();
                return res.status(404).json({ error: 'Boleto não encontrado.' });
            }

            const notaFiscalId = rowsBoleto[0].nota_fiscal_id;

            await pConn.query(
                `UPDATE boletos 
                 SET status_pagamento = 'Pago',
                     data_pagamento = ?,
                     forma_pagamento_id = COALESCE(?, forma_pagamento_id),
                     url_comprovante_pdf = COALESCE(?, url_comprovante_pdf)
                 WHERE id = ?`,
                [data_pagamento || new Date().toISOString().split('T')[0], v_fp, url_comprovante_pdf, id]
            );

            const [rowsPendentes] = await pConn.query(
                `SELECT COUNT(*) AS pendentes FROM boletos WHERE nota_fiscal_id = ? AND status_pagamento != 'Pago'`,
                [notaFiscalId]
            );

            let notaQuitada = false;
            if (Number(rowsPendentes[0]?.pendentes || 0) === 0) {
                await pConn.query(
                    `UPDATE notas_fiscais SET status = 'Paga' WHERE id = ? AND status != 'Cobertura Cartão'`,
                    [notaFiscalId]
                );
                notaQuitada = true;
            }

            await pConn.commit();
            conn.release();
            res.json({
                nota_quitada: notaQuitada,
                message: notaQuitada
                    ? "Última parcela quitada! Nota Fiscal marcada como 100% PAGA automaticamente! 💰✅"
                    : "Baixa de boleto processada com sucesso! 💰✅"
            });
        } catch (errTx) {
            await conn.promise().rollback();
            conn.release();
            res.status(500).json({ error: errTx.message });
        }
    });
});

// 8. Excluir Nota Fiscal
app.delete('/api/notas-fiscais/:id', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;
    db.query(`DELETE FROM notas_fiscais WHERE id = ?`, [id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: "Nota Fiscal e seus boletos associados foram deletados!" });
    });
});

const { XMLParser } = require('fast-xml-parser');

function limparCnpj(valor) {
    return String(valor || '').replace(/\D/g, '');
}

function buscarFornecedorPorCnpj(cnpjLimpo) {
    return new Promise((resolve) => {
        if (!cnpjLimpo) return resolve(null);
        const sql = `
            SELECT id, nome_fantasia, cnpj
            FROM fornecedores
            WHERE REPLACE(REPLACE(REPLACE(cnpj, '.', ''), '/', ''), '-', '') = ?
            LIMIT 1
        `;
        db.query(sql, [cnpjLimpo], (err, rows) => {
            if (err || !rows || rows.length === 0) return resolve(null);
            resolve(rows[0]);
        });
    });
}

// -------------------------------------------------------------------------
// EXTRAÇÃO AUTOMÁTICA DE NOTA FISCAL (XML NF-e + OCR PDF/IMAGEM VIA GEMINI REST)
// -------------------------------------------------------------------------
app.post(
    '/api/notas-fiscais/extrair-dados',
    permitirApenas(['admin', 'coordenador']),
    uploadDocumento.single('arquivo'),
    async (req, res) => {
        if (!req.file) {
            return res.status(400).json({ error: 'Envie um arquivo XML, PDF ou imagem da nota.' });
        }

        const filePath = req.file.path;
        const ext = path.extname(req.file.originalname).toLowerCase();
        const mimetype = req.file.mimetype;

        try {
            let dadosExtraidos = {
                origem: '',
                numero_nf: '',
                serie: '',
                chave_acesso: '',
                data_emissao: '',
                cnpj_fornecedor: '',
                nome_fornecedor: '',
                valor_total: 0,
                descricao: '',
                itens: []
            };

            // CASO 1: XML (NF-e / NFC-e) -> instantâneo e grátis
            if (ext === '.xml' || mimetype.includes('xml')) {
                const xmlRaw = fs.readFileSync(filePath, 'utf-8');
                const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
                const jsonObj = parser.parse(xmlRaw);

                const infNFe = jsonObj?.nfeProc?.NFe?.infNFe || jsonObj?.NFe?.infNFe;
                if (!infNFe) {
                    return res.status(400).json({ error: 'XML inválido ou não é uma NF-e padrão SEFAZ.' });
                }

                const ide = infNFe.ide || {};
                const emit = infNFe.emit || {};
                const total = infNFe.total?.ICMSTot || {};
                const detRaw = infNFe.det;
                const listaDet = Array.isArray(detRaw) ? detRaw : (detRaw ? [detRaw] : []);
                const chaveAttr = String(infNFe['@_Id'] || '').replace(/^NFe/i, '');

                dadosExtraidos = {
                    origem: 'xml',
                    numero_nf: String(ide.nNF || ''),
                    serie: String(ide.serie || ''),
                    chave_acesso: chaveAttr,
                    data_emissao: String(ide.dhEmi || ide.dEmi || '').slice(0, 10),
                    cnpj_fornecedor: String(emit.CNPJ || emit.CPF || ''),
                    nome_fornecedor: String(emit.xFant || emit.xNome || ''),
                    valor_total: Number(total.vNF || 0),
                    descricao: `Importado via XML — ${emit.xFant || emit.xNome || ''}`.trim(),
                    itens: listaDet.map((d) => {
                        const prod = d.prod || {};
                        return {
                            nome: String(prod.xProd || 'Item'),
                            referencia: String(prod.cProd || ''),
                            quantidade: Number(prod.qCom || 1),
                            valor_unitario: Number(prod.vUnCom || 0)
                        };
                    })
                };
            }
            // CASO 2: PDF ou Foto de Nota Física (DANFE, nota antiga, NFS-e, recibo)
            else {
                if (!process.env.GEMINI_API_KEY) {
                    return res.status(500).json({ error: 'GEMINI_API_KEY não configurada no .env.' });
                }

                const base64Data = fs.readFileSync(filePath).toString('base64');
                const prompt = `
Extraia os dados desta nota fiscal (pode ser DANFE NF-e nova, nota fiscal antiga, NFS-e ou recibo) e responda APENAS com um JSON válido no seguinte formato, sem crases ou markdown:
{
  "numero_nf": "string apenas números",
  "serie": "string ou vazio",
  "chave_acesso": "44 dígitos se existir, senão vazio",
  "data_emissao": "YYYY-MM-DD",
  "cnpj_fornecedor": "string com ou sem pontuação",
  "nome_fornecedor": "string",
  "valor_total": 0.00,
  "descricao": "resumo curto dos serviços/produtos",
  "itens": [
    {
      "nome": "descrição do item/serviço",
      "referencia": "código se houver ou vazio",
      "quantidade": 1,
      "valor_unitario": 0.00
    }
  ]
}
Regras:
- valor_total e valor_unitario devem ser números (ponto decimal).
- Se não houver itens detalhados (ex.: NFS-e de serviço), retorne 1 item com a descrição do serviço e o valor_total.
`;

                const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${process.env.GEMINI_API_KEY}`;

                const apiRes = await axios.post(url, {
                    contents: [
                        {
                            parts: [
                                { text: prompt },
                                {
                                    inline_data: {
                                        mime_type: req.file.mimetype,
                                        data: base64Data
                                    }
                                }
                            ]
                        }
                    ],
                    generationConfig: {
                        responseMimeType: 'application/json',
                        temperature: 0.1
                    }
                });

                const textoBruto = apiRes.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
                const textoLimpo = textoBruto
                    .replace(/```json/gi, '')
                    .replace(/```/g, '')
                    .trim();

                const parsed = JSON.parse(textoLimpo);

                dadosExtraidos = {
                    origem: 'ocr_ia',
                    numero_nf: String(parsed.numero_nf || ''),
                    serie: String(parsed.serie || ''),
                    chave_acesso: String(parsed.chave_acesso || ''),
                    data_emissao: String(parsed.data_emissao || '').slice(0, 10),
                    cnpj_fornecedor: String(parsed.cnpj_fornecedor || ''),
                    nome_fornecedor: String(parsed.nome_fornecedor || ''),
                    valor_total: Number(parsed.valor_total || 0),
                    descricao: String(parsed.descricao || ''),
                    itens: Array.isArray(parsed.itens) ? parsed.itens.map((it) => ({
                        nome: String(it.nome || 'Item'),
                        referencia: String(it.referencia || ''),
                        quantidade: Number(it.quantidade || 1),
                        valor_unitario: Number(it.valor_unitario || 0)
                    })) : []
                };
            }

            const fornecedorEncontrado = await buscarFornecedorPorCnpj(limparCnpj(dadosExtraidos.cnpj_fornecedor));
            fs.unlink(filePath, () => {});

            return res.json({
                sucesso: true,
                ...dadosExtraidos,
                fornecedor_id: fornecedorEncontrado ? fornecedorEncontrado.id : null,
                fornecedor_cadastrado_nome: fornecedorEncontrado ? fornecedorEncontrado.nome_fantasia : null
            });
        } catch (err) {
            fs.unlink(filePath, () => {});
            const detalhe = err.response?.data?.error?.message || err.message;
            console.error('❌ Erro ao extrair dados da NF:', detalhe);
            return res.status(500).json({ error: `Falha ao ler o documento: ${detalhe}` });
        }
    }
);

// -------------------------------------------------------------------------
// LOCAIS DE ESTOQUE
// -------------------------------------------------------------------------
app.get('/api/locais-estoque', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    db.query("SELECT * FROM locais_estoque WHERE status = 'Ativo' ORDER BY nome ASC", (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result || []);
    });
});

app.post('/api/locais-estoque', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { nome, descricao } = req.body;
    if (!nome || nome.trim() === "") {
        return res.status(400).json({ error: "O nome do local de estoque é obrigatório." });
    }

    const query = "INSERT INTO locais_estoque (nome, descricao) VALUES (?, ?)";
    db.query(query, [nome.trim(), descricao || null], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ message: "Local de estoque criado com sucesso!", id: result.insertId });
    });
});

// -------------------------------------------------------------------------
// LOCAIS DE ESTOQUE
// -------------------------------------------------------------------------
app.get('/api/locais-estoque', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    db.query("SELECT * FROM locais_estoque WHERE status = 'Ativo' ORDER BY nome ASC", (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result || []);
    });
});

app.post('/api/locais-estoque', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { nome, descricao } = req.body;
    if (!nome || nome.trim() === "") {
        return res.status(400).json({ error: "O nome do local de estoque é obrigatório." });
    }

    const query = "INSERT INTO locais_estoque (nome, descricao) VALUES (?, ?)";
    db.query(query, [nome.trim(), descricao || null], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ message: "Local de estoque criado com sucesso!", id: result.insertId });
    });
});

// =========================================================================
// MÓDULO DE FORNECEDORES (COM VIGÊNCIA CONTRATUAL, SLA E PROTEÇÃO)
// =========================================================================

// 1. LISTAR FORNECEDORES (COM CÁLCULO DE VENCIMENTO DO CONTRATO E TOTAL DE OSs)
app.get('/api/fornecedores', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const query = `
        SELECT 
            f.id, f.nome_fantasia, f.razao_social, f.cnpj, f.contato, 
            f.telefone, f.email, f.especialidade, f.numero_contrato, 
            f.vencimento_contrato, f.sla_horas, f.observacoes,
            f.status, f.contrato_url,
            DATEDIFF(f.vencimento_contrato, CURDATE()) AS dias_vencimento_contrato,
            (SELECT COUNT(*) FROM chamados c WHERE c.fornecedor_id = f.id OR c.fornecedor_externo_id = f.id) AS total_os
        FROM fornecedores f
        ORDER BY f.nome_fantasia ASC
    `;
    db.query(query, (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result || []);
    });
});

// 2. CADASTRAR NOVO FORNECEDOR
app.post('/api/fornecedores', permitirApenas(['admin', 'coordenador', 'tecnico']), uploadDocumento.single('contrato'), (req, res) => {
    const { 
        nome_fantasia, razao_social, cnpj, contato, telefone, email, 
        especialidade, numero_contrato, vencimento_contrato, sla_horas, observacoes, status 
    } = req.body;

    if (!nome_fantasia || !nome_fantasia.trim()) {
        return res.status(400).json({ error: "O Nome Fantasia é obrigatório." });
    }

    const contrato_url = req.file ? `/uploads/${req.file.filename}` : null;
    const cnpjLimpo = cnpj && cnpj.trim() !== '' ? cnpj.trim() : null;

    const inserirFornecedor = () => {
        const query = `
            INSERT INTO fornecedores 
            (nome_fantasia, razao_social, cnpj, contato, telefone, email, especialidade, numero_contrato, vencimento_contrato, sla_horas, observacoes, status, contrato_url) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;
        const values = [
            nome_fantasia.trim(),
            razao_social || null,
            cnpjLimpo,
            contato || null,
            telefone || null,
            email || null,
            especialidade || null,
            numero_contrato || null,
            vencimento_contrato && vencimento_contrato !== '' ? vencimento_contrato : null,
            sla_horas && sla_horas !== '' ? Number(sla_horas) : null,
            observacoes || null,
            status || 'Ativo',
            contrato_url
        ];

        db.query(query, values, (err, result) => {
            if (err) return res.status(500).json({ error: err.message });
            res.status(201).json({ message: "Fornecedor cadastrado com sucesso!", id: result.insertId, contrato_url });
        });
    };

    // Valida CNPJ duplicado se informado
    if (cnpjLimpo) {
        db.query("SELECT id, nome_fantasia FROM fornecedores WHERE cnpj = ? LIMIT 1", [cnpjLimpo], (errCheck, rows) => {
            if (!errCheck && rows && rows.length > 0) {
                return res.status(400).json({ error: `Já existe um fornecedor cadastrado com este CNPJ (${rows[0].nome_fantasia}).` });
            }
            inserirFornecedor();
        });
    } else {
        inserirFornecedor();
    }
});

// 3. ATUALIZAR FORNECEDOR
app.put('/api/fornecedores/:id', permitirApenas(['admin', 'coordenador', 'tecnico']), uploadDocumento.single('contrato'), (req, res) => {
    const { id } = req.params;
    const { 
        nome_fantasia, razao_social, cnpj, contato, telefone, email, 
        especialidade, numero_contrato, vencimento_contrato, sla_horas, observacoes, status 
    } = req.body;

    const novoContratoUrl = req.file ? `/uploads/${req.file.filename}` : null;

    const query = `
        UPDATE fornecedores SET 
            nome_fantasia = ?,
            razao_social = ?,
            cnpj = ?,
            contato = ?,
            telefone = ?,
            email = ?,
            especialidade = ?,
            numero_contrato = ?,
            vencimento_contrato = ?,
            sla_horas = ?,
            observacoes = ?,
            status = ?,
            contrato_url = COALESCE(?, contrato_url)
        WHERE id = ?
    `;

    const values = [
        nome_fantasia.trim(),
        razao_social || null,
        cnpj && cnpj.trim() !== '' ? cnpj.trim() : null,
        contato || null,
        telefone || null,
        email || null,
        especialidade || null,
        numero_contrato || null,
        vencimento_contrato && vencimento_contrato !== '' ? vencimento_contrato : null,
        sla_horas && sla_horas !== '' ? Number(sla_horas) : null,
        observacoes || null,
        status || 'Ativo',
        novoContratoUrl,
        id
    ];

    db.query(query, values, (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: "Fornecedor atualizado com sucesso!", contrato_url: novoContratoUrl });
    });
});

// 4. EXCLUIR OU INATIVAR FORNECEDOR (PROTEÇÃO CONTRA QUEBRA DE HISTÓRICO)
app.delete('/api/fornecedores/:id', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;

    const sqlCheck = `
        SELECT 
            (SELECT COUNT(*) FROM chamados WHERE fornecedor_id = ? OR fornecedor_externo_id = ?) AS qtd_os,
            (SELECT COUNT(*) FROM notas_fiscais WHERE fornecedor_id = ?) AS qtd_nf,
            (SELECT COUNT(*) FROM orcamentos_externos WHERE fornecedor_id = ?) AS qtd_orc
    `;

    db.query(sqlCheck, [id, id, id, id], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });

        const vinculos = (rows[0]?.qtd_os || 0) + (rows[0]?.qtd_nf || 0) + (rows[0]?.qtd_orc || 0);

        if (vinculos > 0) {
            // Se já possui histórico financeiro ou técnico, apenas inativa para preservar auditoria
            db.query("UPDATE fornecedores SET status = 'Inativo' WHERE id = ?", [id], (errUp) => {
                if (errUp) return res.status(500).json({ error: errUp.message });
                return res.json({ 
                    inativado: true,
                    message: `Este fornecedor possui ${vinculos} registro(s) vinculado(s) (OS/NF/Orçamentos). Para preservar o histórico, ele foi marcado como INATIVO.` 
                });
            });
        } else {
            db.query("DELETE FROM fornecedores WHERE id = ?", [id], (errDel) => {
                if (errDel) return res.status(500).json({ error: errDel.message });
                return res.json({ inativado: false, message: "Fornecedor removido permanentemente!" });
            });
        }
    });
});

// =========================================================================
// MÓDULO FISCAL: CADASTRO DE MEIOS DE PAGAMENTO & CONCILIAÇÃO POR CARTÃO/CONTA
// =========================================================================

// 1. Listar meios de pagamento (ativos por padrão, ou todos com ?todos=1)
app.get('/api/formas-pagamento', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const todos = req.query.todos === '1';
    const sql = todos
        ? "SELECT * FROM formas_pagamento ORDER BY ativo DESC, tipo ASC, nome ASC"
        : "SELECT * FROM formas_pagamento WHERE ativo = 1 ORDER BY tipo ASC, nome ASC";

    db.query(sql, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results || []);
    });
});

// 2. Cadastrar novo meio de pagamento (Cartão XX, YY, ZZ, PIX, Dinheiro, Boleto)
app.post('/api/formas-pagamento', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { nome, tipo, ultimos_digitos, bandeira_banco, dia_fechamento, dia_vencimento, limite_mensal } = req.body;

    if (!nome || !tipo) {
        return res.status(400).json({ error: "Nome e tipo do meio de pagamento são obrigatórios." });
    }

    const sql = `
        INSERT INTO formas_pagamento 
        (nome, tipo, ultimos_digitos, bandeira_banco, dia_fechamento, dia_vencimento, limite_mensal, ativo)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    `;
    const values = [
        nome.trim(),
        tipo,
        ultimos_digitos ? String(ultimos_digitos).trim() : null,
        bandeira_banco ? String(bandeira_banco).trim() : null,
        dia_fechamento ? Number(dia_fechamento) : null,
        dia_vencimento ? Number(dia_vencimento) : null,
        limite_mensal ? Number(limite_mensal) : null
    ];

    db.query(sql, values, (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ message: "Meio de pagamento cadastrado com sucesso!", id: result.insertId });
    });
});

// 3. Atualizar meio de pagamento
app.put('/api/formas-pagamento/:id', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;
    const { nome, tipo, ultimos_digitos, bandeira_banco, dia_fechamento, dia_vencimento, limite_mensal, ativo } = req.body;

    const sql = `
        UPDATE formas_pagamento
        SET nome = ?, tipo = ?, ultimos_digitos = ?, bandeira_banco = ?,
            dia_fechamento = ?, dia_vencimento = ?, limite_mensal = ?, ativo = ?
        WHERE id = ?
    `;
    const values = [
        nome.trim(),
        tipo,
        ultimos_digitos ? String(ultimos_digitos).trim() : null,
        bandeira_banco ? String(bandeira_banco).trim() : null,
        dia_fechamento ? Number(dia_fechamento) : null,
        dia_vencimento ? Number(dia_vencimento) : null,
        limite_mensal ? Number(limite_mensal) : null,
        ativo !== undefined ? (ativo ? 1 : 0) : 1,
        id
    ];

    db.query(sql, values, (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: "Meio de pagamento atualizado!" });
    });
});



// -------------------------------------------------------------------------
// FILTROS DE ÁGUA & QUALIDADE DA ÁGUA
// -------------------------------------------------------------------------

// 1. Listar Pontos Monitorados + Previsão de Demanda de Refis (30 dias)
app.get('/api/filtros', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const query = `
        SELECT f.id, f.nome, f.setor_id, f.equipamento_id, f.item_estoque_id, f.modelo_refil,
               f.data_ultima_troca, f.periodicidade_meses, f.observacoes, f.cubic_acumulado,
               s.nome AS setor_nome,
               e.nome AS equipamento_nome, e.patrimonio AS equipamento_patrimonio,
               ie.nome AS item_estoque_nome, ie.quantidade AS item_estoque_saldo, ie.valor_unitario AS item_estoque_valor,
               DATE_ADD(f.data_ultima_troca, INTERVAL COALESCE(f.periodicidade_meses, 3) MONTH) AS data_vencimento,
               DATEDIFF(DATE_ADD(f.data_ultima_troca, INTERVAL COALESCE(f.periodicidade_meses, 3) MONTH), CURDATE()) AS dias_restantes
        FROM filtros_agua f
        LEFT JOIN setores s ON f.setor_id = s.id
        LEFT JOIN equipamentos e ON f.equipamento_id = e.id
        LEFT JOIN itens_estoque ie ON f.item_estoque_id = ie.id
        WHERE COALESCE(f.ativo, 1) = 1
        ORDER BY data_vencimento ASC, f.nome ASC
    `;
    db.query(query, (err, result) => {
        if (err) {
            console.error("❌ Erro ao listar filtros de água:", err.message);
            return res.status(500).json({ error: err.message });
        }
        res.json(result || []);
    });
});

// 2. Histórico Individual de um Ponto de Filtragem
app.get('/api/filtros/:id/historico', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const { id } = req.params;
    const query = `
        SELECT id, filtro_id, data_troca, tecnico_nome, obs_intervencao
        FROM filtros_historico
        WHERE filtro_id = ?
        ORDER BY data_troca DESC, id DESC
    `;
    db.query(query, [id], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results || []);
    });
});

// 3. Cadastrar Novo Ponto de Filtragem
app.post('/api/filtros', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { nome, setor_id, equipamento_id, item_estoque_id, modelo_refil, data_ultima_troca, periodicidade_meses, observacoes } = req.body;

    if (!nome || !setor_id) {
        return res.status(400).json({ error: "Identificação do ponto e setor são obrigatórios." });
    }

    const v_setor = Number(setor_id);
    const v_equip = equipamento_id && equipamento_id !== "" && equipamento_id !== "null" ? Number(equipamento_id) : null;
    const v_item = item_estoque_id && item_estoque_id !== "" && item_estoque_id !== "null" ? Number(item_estoque_id) : null;
    const v_periodo = periodicidade_meses ? Number(periodicidade_meses) : 3;
    const v_data = data_ultima_troca || new Date().toISOString().split('T')[0];

    const query = `
        INSERT INTO filtros_agua 
        (nome, setor_id, equipamento_id, item_estoque_id, modelo_refil, data_ultima_troca, periodicidade_meses, observacoes) 
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;

    db.query(query, [nome.trim(), v_setor, v_equip, v_item, modelo_refil || null, v_data, v_periodo, observacoes || null], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ message: "Ponto de filtragem monitorado com sucesso!", id: result.insertId });
    });
});

// 4. Editar Ponto de Filtragem Existente
app.put('/api/filtros/:id', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { id } = req.params;
    const { nome, setor_id, equipamento_id, item_estoque_id, modelo_refil, data_ultima_troca, periodicidade_meses, observacoes } = req.body;

    const v_setor = setor_id ? Number(setor_id) : null;
    const v_equip = equipamento_id && equipamento_id !== "" && equipamento_id !== "null" ? Number(equipamento_id) : null;
    const v_item = item_estoque_id && item_estoque_id !== "" && item_estoque_id !== "null" ? Number(item_estoque_id) : null;
    const v_periodo = periodicidade_meses ? Number(periodicidade_meses) : 3;

    const query = `
        UPDATE filtros_agua
        SET nome = ?,
            setor_id = ?,
            equipamento_id = ?,
            item_estoque_id = ?,
            modelo_refil = ?,
            data_ultima_troca = COALESCE(?, data_ultima_troca),
            periodicidade_meses = ?,
            observacoes = ?
        WHERE id = ?
    `;

    db.query(query, [nome.trim(), v_setor, v_equip, v_item, modelo_refil || null, data_ultima_troca || null, v_periodo, observacoes || null, id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: "Ponto de filtragem atualizado com sucesso!" });
    });
});

// 5. Excluir / Desativar Ponto Duplicado ou Removido
app.delete('/api/filtros/:id', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;
    db.query("UPDATE filtros_agua SET ativo = 0 WHERE id = ?", [id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: "Ponto de filtragem removido do cronograma." });
    });
});

// 6. Registrar Troca de Refil (com data real da troca, baixa de estoque e log no prontuário)
app.post('/api/filtros/baixa', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { filtro_id, data_troca, tecnico_nome, obs_intervencao, item_id, quantity, quantidade } = req.body;
    const qtd_usada = Number(quantidade || quantity || 0);
    const dataExecucao = data_troca || new Date().toISOString().split('T')[0];

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        conn.query("SELECT id, nome, equipamento_id, periodicidade_meses FROM filtros_agua WHERE id = ?", [filtro_id], (errFiltro, resFiltro) => {
            if (errFiltro || resFiltro.length === 0) {
                return conn.rollback(() => { conn.release(); res.status(404).json({ error: "Ponto de filtragem não encontrado." }); });
            }

            const filtro = resFiltro[0];

            const queryUpdate = `UPDATE filtros_agua SET data_ultima_troca = GREATEST(COALESCE(data_ultima_troca, ?), ?) WHERE id = ?`;
            conn.query(queryUpdate, [dataExecucao, dataExecucao, filtro_id], (errUp) => {
                if (errUp) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });

                const finalizarComProntuario = (logFinal, callbackFinal) => {
                    const queryHist = `INSERT INTO filtros_historico (filtro_id, data_troca, tecnico_nome, obs_intervencao) VALUES (?, ?, ?, ?)`;
                    conn.query(queryHist, [filtro_id, dataExecucao, tecnico_nome || 'Técnico', logFinal], (errHist) => {
                        if (errHist) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHist.message }); });

                        // Se o ponto está vinculado a um bebedouro cadastrado, registra também na linha do tempo do ativo
                        if (filtro.equipamento_id) {
                            const descAtivo = `[QUALIDADE DA ÁGUA / TROCA DE REFIL] ${filtro.nome}: ${logFinal}`;
                            conn.query(
                                `INSERT INTO equipamentos_historico (equipamento_id, status_anterior, status_novo, descricao_log, tecnico_nome, data_movimentacao) VALUES (?, 'Ativo', 'Ativo', ?, ?, NOW())`,
                                [filtro.equipamento_id, descAtivo, tecnico_nome || 'Técnico'],
                                (errEqHist) => {
                                    if (errEqHist) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errEqHist.message }); });
                                    callbackFinal();
                                }
                            );
                        } else {
                            callbackFinal();
                        }
                    });
                };

                if (item_id && qtd_usada > 0) {
                    conn.query("SELECT nome, quantidade, valor_unitario FROM itens_estoque WHERE id = ?", [item_id], (errEstoque, results) => {
                        if (errEstoque || results.length === 0) {
                            return conn.rollback(() => { conn.release(); res.status(400).json({ error: "Item de refil não localizado no almoxarifado." }); });
                        }

                        const item = results[0];
                        if (item.quantidade < qtd_usada) {
                            return conn.rollback(() => { conn.release(); res.status(400).json({ error: `Estoque insuficiente! Saldo atual: ${item.quantidade} un.` }); });
                        }

                        const custo_total = Number(item.valor_unitario || 0) * qtd_usada;
                        const log_intervencao = `${obs_intervencao || 'Troca de refil.'} [Peça Deduzida: ${qtd_usada}x ${item.nome} | Custo Médio: R$ ${custo_total.toFixed(2)}]`;

                        conn.query("UPDATE filtros_agua SET cubic_acumulado = COALESCE(cubic_acumulado, 0) + ? WHERE id = ?", [custo_total, filtro_id], (errCusto) => {
                            if (errCusto) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCusto.message }); });

                            conn.query("UPDATE itens_estoque SET quantidade = quantidade - ? WHERE id = ?", [qtd_usada, item_id], (errDeduz) => {
                                if (errDeduz) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errDeduz.message }); });

                                finalizarComProntuario(log_intervencao, () => {
                                    conn.commit((errCommit) => {
                                        if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                                        conn.release();
                                        res.json({ message: "Refil trocado, estoque deduzido e prontuário atualizado! 🚰✅" });
                                    });
                                });
                            });
                        });
                    });
                } else {
                    finalizarComProntuario(obs_intervencao || 'Troca manual sem peça do estoque', () => {
                        conn.commit((errCommit) => {
                            if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                            conn.release();
                            res.json({ message: "Troca registrada com sucesso!" });
                        });
                    });
                }
            });
        });
    });
});

// -------------------------------------------------------------------------
// MÓDULO DE DOCUMENTOS
// -------------------------------------------------------------------------
app.post('/api/documentos', permitirApenas(['admin', 'coordenador', 'tecnico']), uploadDocumento.single('arquivo'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: "Nenhum arquivo foi enviado." });
    }

    const { chamado_id, setor_id, equipamento_id, usuario_id } = req.body;

    if (!chamado_id || chamado_id === "null" || chamado_id === "undefined") {
        return res.status(400).json({ error: "Vínculo com o Chamado é obrigatório para auditoria." });
    }
    if (!usuario_id || usuario_id === "null" || usuario_id === "undefined") {
        return res.status(400).json({ error: "Identificação do Usuário é obrigatória para auditoria." });
    }

    const nome_original = req.file.originalname;
    const nome_armazenamento = req.file.filename;
    const url_arquivo = `/uploads/${req.file.filename}`;
    const tipo_mimetype = req.file.mimetype;

    const v_chamado_id = Number(chamado_id);
    const v_usuario_id = Number(usuario_id);
    const v_setor_id = setor_id && setor_id !== "null" && setor_id !== "undefined" ? Number(setor_id) : null;
    const v_equipamento_id = equipamento_id && equipamento_id !== "null" && equipamento_id !== "undefined" ? Number(equipamento_id) : null;

    const query = `
        INSERT INTO documentos (nome_original, nome_armazenamento, url_arquivo, tipo_mimetype, chamado_id, setor_id, equipamento_id, usuario_id) 
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const values = [nome_original, nome_armazenamento, url_arquivo, tipo_mimetype, v_chamado_id, v_setor_id, v_equipamento_id, v_usuario_id];

    db.query(query, values, (err, result) => {
        if (err) {
            console.error("❌ Erro ao salvar documento no banco:", err.message);
            return res.status(500).json({ error: err.message });
        }

        const msgHist = `📎 Novo anexo adicionado: ${nome_original}`;
        const queryHist = "INSERT INTO chamados_historico (chamado_id, tecnico_nome, texto_historico, status_momento, data_registro) VALUES (?, 'Sistema', ?, 'Em Atendimento', NOW())";
        
        db.query(queryHist, [v_chamado_id, msgHist], (errHist) => {
            if (errHist) console.error("⚠️ Falha ao gerar log de histórico do anexo:", errHist.message);
            res.status(201).json({ message: "Documento anexado com sucesso!", id: result.insertId });
        });
    });
});

app.get('/api/documentos', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const { chamado_id, setor_id, equipamento_id } = req.query;

    let query = `
        SELECT d.id, d.nome_original, d.url_arquivo, d.tipo_mimetype, d.data_upload, d.chamado_id, d.equipamento_id, d.setor_id,
               u.nome as usuario_nome, s.nome as setor_nome, e.nome as equipamento_nome, e.patrimonio as equipamento_patrimonio
        FROM documentos d
        JOIN usuarios u ON d.usuario_id = u.id
        LEFT JOIN setores s ON d.setor_id = s.id
        LEFT JOIN equipamentos e ON d.equipamento_id = e.id
        WHERE 1=1
    `;
    const params = [];

    if (chamado_id) {
        query += ` AND d.chamado_id = ?`;
        params.push(Number(chamado_id));
    }
    if (setor_id) {
        query += ` AND d.setor_id = ?`;
        params.push(Number(setor_id));
    }
    if (equipamento_id) {
        query += ` AND d.equipamento_id = ?`;
        params.push(Number(equipamento_id));
    }

    query += ` ORDER BY d.data_upload DESC`;

    db.query(query, params, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results || []);
    });
});

app.post('/api/equipamentos/trocar', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { 
        equipamento_atual_id, 
        equipamento_reserva_id,
        chamado_id, 
        tecnico_nome, 
        setor_destino_id,
        setor_manutencao_id // Opcional: pode vir do front se enviado
    } = req.body;

    if (!equipamento_atual_id || !equipamento_reserva_id || !setor_destino_id) {
        return res.status(400).json({ error: "Dados incompletos para processar a substituição." });
    }

    // Configure aqui o ID do setor correspondente (ex: Oficina, Engenharia Clínica ou Estoque Reserva)
    // Se não enviado na requisição, coloque o ID padrão do banco de dados:
    const SETOR_MANUTENCAO_DESTINO = setor_manutencao_id || 129; 

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        const queryInfo = `SELECT id, nome, patrimonio, status, setor_id FROM equipamentos WHERE id IN (?, ?)`;
        conn.query(queryInfo, [equipamento_atual_id, equipamento_reserva_id], (errInfo, eqResults) => {
            if (errInfo || eqResults.length < 2) {
                return conn.rollback(() => {
                    conn.release();
                    res.status(400).json({ error: "Não foi possível localizar os dados de ambos os equipamentos." });
                });
            }

            const eqAntigo = eqResults.find(e => e.id === Number(equipamento_atual_id));
            const eqNovo = eqResults.find(e => e.id === Number(equipamento_reserva_id));

            // 1. O equipamento avariado passa para 'Em Manutenção' e é alocado no setor de manutenção/oficina
            const queryUpdateAntigo = `
                UPDATE equipamentos 
                SET status = 'Em Manutenção', 
                    setor_id = ? 
                WHERE id = ?`;
            
            conn.query(queryUpdateAntigo, [SETOR_MANUTENCAO_DESTINO, equipamento_atual_id], (errUpAntigo) => {
                if (errUpAntigo) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUpAntigo.message }); });

                // 2. O equipamento reserva passa para 'Ativo' no setor onde ocorreu a troca
                const queryUpdateNovo = `
                    UPDATE equipamentos 
                    SET status = 'Ativo', 
                        setor_id = ? 
                    WHERE id = ?`;

                conn.query(queryUpdateNovo, [setor_destino_id, equipamento_reserva_id], (errUpNovo) => {
                    if (errUpNovo) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUpNovo.message }); });

                    // 3. Log de histórico do ativo retirado
                    const logDescricaoAntigo = `Retirado do setor devido a avaria relatada${chamado_id ? ` na OS #${chamado_id}` : ''}. Encaminhado para manutenção e substituído pelo equipamento ${eqNovo.nome} (Pat: ${eqNovo.patrimonio}).`;
                    const queryHistAntigo = `
                        INSERT INTO equipamentos_historico 
                        (equipamento_id, setor_origem_id, setor_destino_id, status_anterior, status_novo, descricao_log, tecnico_nome, data_movimentacao) 
                        VALUES (?, ?, ?, ?, 'Em Manutenção', ?, ?, NOW())`;

                    conn.query(queryHistAntigo, [equipamento_atual_id, eqAntigo.setor_id, SETOR_MANUTENCAO_DESTINO, eqAntigo.status, logDescricaoAntigo, tecnico_nome || 'Técnico'], (errHistA) => {
                        if (errHistA) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHistA.message }); });

                        // 4. Log de histórico do ativo que entrou
                        const logDescricaoNovo = `Instalado no setor (ID: ${setor_destino_id}) em substituição/permuta ao equipamento ${eqAntigo.nome} (Pat: ${eqAntigo.patrimonio}).`;
                        const queryHistNovo = `
                            INSERT INTO equipamentos_historico 
                            (equipamento_id, setor_origem_id, setor_destino_id, status_anterior, status_novo, descricao_log, tecnico_nome, data_movimentacao) 
                            VALUES (?, ?, ?, ?, 'Ativo', ?, ?, NOW())`;

                        conn.query(queryHistNovo, [equipamento_reserva_id, eqNovo.setor_id, setor_destino_id, eqNovo.status, logDescricaoNovo, tecnico_nome || 'Técnico'], (errHistN) => {
                            if (errHistN) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHistN.message }); });

                            // 5. Atualização da OS com o novo equipamento vinculado
                            if (chamado_id && chamado_id !== "0" && chamado_id !== "null") {
                                const queryUpdateChamado = `UPDATE chamados SET equipamento_id = ? WHERE id = ?`;
                                conn.query(queryUpdateChamado, [equipamento_reserva_id, chamado_id], (errChamado) => {
                                    if (errChamado) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errChamado.message }); });

                                    const msgHistOs = `[🔄 SUBSTITUIÇÃO/PERMUTA DE ATIVO] Equipamento anterior (Pat: ${eqAntigo.patrimonio}) enviado para Manutenção. Novo equipamento instalado no setor (Pat: ${eqNovo.patrimonio}).`;
                                    const queryHistOs = `
                                        INSERT INTO chamados_historico (chamado_id, tecnico_nome, texto_historico, status_momento, data_registro) 
                                        VALUES (?, ?, ?, 'Em Atendimento', NOW())`;

                                    conn.query(queryHistOs, [chamado_id, tecnico_nome || 'Técnico', msgHistOs], (errHistOs) => {
                                        if (errHistOs) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHistOs.message }); });

                                        conn.commit((errCommit) => {
                                            if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                                            conn.release();
                                            res.json({ message: "Troca e logs de rastreabilidade gravados com sucesso!" });
                                        });
                                    });
                                });
                            } else {
                                conn.commit((errCommit) => {
                                    if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                                    conn.release();
                                    res.json({ message: "Troca e logs de rastreabilidade gravados com sucesso!" });
                                });
                            }
                        });
                    });
                });
            });
        });
    });
});

// LISTAR EQUIPAMENTOS EM RESERVA (COMPATÍVEIS POR TIPO)
app.get('/api/equipamentos/reservas', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const equipamentoBaseId = req.query.tipo_de_equipamento_com_base_em;

    if (!equipamentoBaseId) {
        return res.status(400).json({ error: "ID do equipamento base é obrigatório." });
    }

    // 1. Descobre o tipo_id do equipamento que está com problema
    const queryTipo = `SELECT tipo_id, tipo_equipamento_id FROM equipamentos WHERE id = ?`;

    db.query(queryTipo, [equipamentoBaseId], (errTipo, rowsTipo) => {
        if (errTipo) return res.status(500).json({ error: errTipo.message });
        if (rowsTipo.length === 0) return res.status(404).json({ error: "Equipamento base não encontrado." });

        const tipoId = rowsTipo[0].tipo_id || rowsTipo[0].tipo_equipamento_id;

        // 2. Busca ativos com status 'Reserva', do mesmo tipo e diferentes do ativo que deu defeito
        const queryReservas = `
            SELECT e.id, e.nome, e.patrimonio, e.modelo, e.fabricante, s.nome as setor_nome
            FROM equipamentos e
            LEFT JOIN setores s ON e.setor_id = s.id
            WHERE e.status = 'Reserva'
              AND (e.tipo_id = ? OR e.tipo_equipamento_id = ?)
              AND e.id != ?
            ORDER BY e.nome ASC
        `;

        db.query(queryReservas, [tipoId, tipoId, equipamentoBaseId], (errRes, reservas) => {
            if (errRes) return res.status(500).json({ error: errRes.message });
            res.json(reservas || []);
        });
    });
});

// -------------------------------------------------------------------------
// GASES MEDICINAIS & MANIFOLD (VERSÃO PRODUÇÃO)
// -------------------------------------------------------------------------

// 1. Obter status do Manifold
app.get('/api/gases/manifold', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    db.query("SELECT * FROM gases_manifold WHERE id = 1", (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        if (results.length === 0) {
            return res.json({ id: 1, ramal_ativo: 'A', status_ramal_a: 'Em Uso', status_ramal_b: 'Cheio', capacidade_por_ramal: 12 });
        }
        res.json(results[0]);
    });
});

// 2. Registrar a Virada do Manifold
app.post('/api/gases/manifold/virada', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { ramal_que_esvaziou, tecnico_nome, pressao_rede_bar, pressao_cilindros_bar, data_virada, observacao } = req.body;
    const dataEvento = data_virada ? new Date(data_virada) : new Date();

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        conn.query("SELECT * FROM gases_manifold WHERE id = 1 FOR UPDATE", (errMan, resMan) => {
            if (errMan || resMan.length === 0) {
                return conn.rollback(() => { conn.release(); res.status(500).json({ error: "Manifold não localizado." }); });
            }

            const manifold = resMan[0];
            const ramalAntigo = ramal_que_esvaziou || manifold.ramal_ativo;
            const novoRamalAtivo = ramalAntigo === 'A' ? 'B' : 'A';
            const qtdTroca = Number(manifold.capacidade_por_ramal || 12);

            let duracaoHoras = null;
            if (manifold.data_ultima_virada) {
                const ms = dataEvento.getTime() - new Date(manifold.data_ultima_virada).getTime();
                if (ms > 0) duracaoHoras = Number((ms / (1000 * 60 * 60)).toFixed(1));
            }

            // Prioriza o gás marcado com usa_manifold = 1; fallback para Oxigênio de maior capacidade
            const sqlGasManifold = `
                SELECT id, quantidade_atual, valor_ultimo_cilindro 
                FROM gases_estoque 
                WHERE usa_manifold = 1 OR tipo_gas LIKE '%Oxigênio%'
                ORDER BY usa_manifold DESC, capacidade_cilindro DESC
                LIMIT 1
            `;

            conn.query(sqlGasManifold, (errO2, resO2) => {
                if (errO2 || resO2.length === 0) {
                    return conn.rollback(() => { conn.release(); res.status(404).json({ error: "Gás principal do Manifold não configurado." }); });
                }

                const estoqueO2 = resO2[0];
                if (estoqueO2.quantidade_atual < qtdTroca) {
                    return conn.rollback(() => {
                        conn.release();
                        res.status(400).json({
                            error: `Estoque insuficiente! Saldo cheio: ${estoqueO2.quantidade_atual} un. Necessário: ${qtdTroca} un.`
                        });
                    });
                }

                // Deduz 12 cheios e soma 12 cascos vazios na central
                conn.query(
                    "UPDATE gases_estoque SET quantidade_atual = quantidade_atual - ?, quantidade_vazios = quantidade_vazios + ? WHERE id = ?",
                    [qtdTroca, qtdTroca, estoqueO2.id],
                    (errUpEst) => {
                        if (errUpEst) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUpEst.message }); });

                        const updateManifoldSql = `
                            UPDATE gases_manifold 
                            SET ramal_ativo = ?, 
                                status_ramal_a = CASE WHEN ? = 'A' THEN 'Em Uso' ELSE 'Cheio' END,
                                status_ramal_b = CASE WHEN ? = 'B' THEN 'Em Uso' ELSE 'Cheio' END,
                                data_ultima_virada = ?,
                                ultimo_tecnico = ?,
                                observacao = ?
                            WHERE id = 1
                        `;
                        const obsManifold = observacao ? String(observacao).trim() : `Virada de manifold para Ramal ${novoRamalAtivo}`;

                        conn.query(
                            updateManifoldSql,
                            [novoRamalAtivo, novoRamalAtivo, novoRamalAtivo, dataEvento, tecnico_nome || 'Técnico', obsManifold],
                            (errUpMan) => {
                                if (errUpMan) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUpMan.message }); });

                                const duracaoTexto = duracaoHoras !== null ? ` (Duração: ${duracaoHoras}h)` : '';
                                const logVirada = `[VIRADA MANIFOLD] Ramal ${ramalAntigo} esvaziou${duracaoTexto}. Ramal ${novoRamalAtivo} assumiu a rede. ${qtdTroca} cilindros trocados. ${observacao ? observacao : ''}`.trim();

                                const queryHist = `
                                    INSERT INTO gases_movimentacoes 
                                    (tipo_gas_id, tipo_movimentacao, quantidade_cilindros, valor_unitario_cilindro, tecnico_responsavel, observacao, tempo_duracao_horas, pressao_rede_bar, pressao_cilindros_bar, data_movimentacao)
                                    VALUES (?, 'Saida', ?, ?, ?, ?, ?, ?, ?, ?)
                                `;

                                conn.query(
                                    queryHist,
                                    [
                                        estoqueO2.id,
                                        qtdTroca,
                                        estoqueO2.valor_ultimo_cilindro || 0,
                                        tecnico_nome || 'Técnico',
                                        logVirada,
                                        duracaoHoras,
                                        pressao_rede_bar || null,
                                        pressao_cilindros_bar || null,
                                        dataEvento
                                    ],
                                    (errHist) => {
                                        if (errHist) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHist.message }); });

                                        conn.commit((errCommit) => {
                                            if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                                            conn.release();
                                            res.json({
                                                message: `Manifold virado para Ramal ${novoRamalAtivo}! Carga anterior durou ${duracaoHoras || '---'} horas.`,
                                                duracao_horas: duracaoHoras
                                            });
                                        });
                                    }
                                );
                            }
                        );
                    }
                );
            });
        });
    });
});

// 3. Listar Gases e Saldo
app.get('/api/gases', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const query = `
        SELECT *, 
               (quantidade_atual * capacidade_cilindro) AS volume_total_m3,
               (quantidade_atual <= estoque_minimo) AS alerta_estoque
        FROM gases_estoque 
        ORDER BY usa_manifold DESC, tipo_gas ASC
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results || []);
    });
});

// 4. Cadastrar Novo Tipo de Gás
app.post('/api/gases', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { tipo_gas, capacidade_cilindro, estoque_minimo, usa_manifold } = req.body;
    if (!tipo_gas || !capacidade_cilindro) {
        return res.status(400).json({ error: "O nome do gás e a capacidade são obrigatórios." });
    }

    const query = `
        INSERT INTO gases_estoque (tipo_gas, capacidade_cilindro, estoque_minimo, quantidade_atual, quantidade_vazios, usa_manifold) 
        VALUES (?, ?, ?, 0, 0, ?)
    `;
    db.query(query, [tipo_gas.trim(), Number(capacidade_cilindro), Number(estoque_minimo || 5), usa_manifold ? 1 : 0], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ message: "Tipo de gás cadastrado com sucesso!", id: result.insertId });
    });
});

// 5. Registrar Compra / Entrada com Comprovante (e abatimento de cascos vazios devolvidos)
app.post('/api/gases/entrada', permitirApenas(['admin', 'coordenador', 'tecnico']), uploadDocumento.single('comprovante_pdf'), (req, res) => {
    const { tipo_gas_id, quantidade_cilindros, valor_unitario_cilindro, fornecedor_id, numero_nf, cascos_devolvidos, tecnico_nome, observacao } = req.body;

    const qtd_entrada = Number(quantidade_cilindros || 0);
    const qtd_devolvidos = Number(cascos_devolvidos ?? qtd_entrada); // Por padrão, troca 1x1 com o caminhão
    const v_unitario = Number(String(valor_unitario_cilindro || '0').replace(',', '.')) || 0;
    const v_forn_id = fornecedor_id && fornecedor_id !== '' ? Number(fornecedor_id) : null;
    const url_comprovante = req.file ? `/uploads/${req.file.filename}` : null;
    const obsSanitizada = observacao ? String(observacao).trim().slice(0, 500) : "Entrada de lote recebido do fornecedor.";

    if (!tipo_gas_id || qtd_entrada <= 0) {
        return res.status(400).json({ error: "Selecione o gás e informe uma quantidade recebida válida." });
    }

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        const queryUpdate = `
            UPDATE gases_estoque 
            SET quantidade_atual = quantidade_atual + ?,
                quantidade_vazios = GREATEST(0, quantidade_vazios - ?),
                valor_ultimo_cilindro = IF(? > 0, ?, valor_ultimo_cilindro) 
            WHERE id = ?
        `;
        conn.query(queryUpdate, [qtd_entrada, qtd_devolvidos, v_unitario, v_unitario, Number(tipo_gas_id)], (errUp) => {
            if (errUp) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });

            const queryHist = `
                INSERT INTO gases_movimentacoes 
                (tipo_gas_id, tipo_movimentacao, quantidade_cilindros, valor_unitario_cilindro, fornecedor_id, numero_nf, tecnico_responsavel, observacao, url_comprovante, data_movimentacao) 
                VALUES (?, 'Entrada', ?, ?, ?, ?, ?, ?, ?, NOW())
            `;
            conn.query(
                queryHist,
                [Number(tipo_gas_id), qtd_entrada, v_unitario, v_forn_id, numero_nf || null, tecnico_nome || 'Sistema', obsSanitizada, url_comprovante],
                (errHist) => {
                    if (errHist) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHist.message }); });

                    conn.commit((errCommit) => {
                        if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                        conn.release();
                        res.json({ message: "Entrada e canhoto registrados com sucesso!" });
                    });
                }
            );
        });
    });
});

// 6. Registrar Consumo Avulso / Envio para Setor Hospitalar
app.post('/api/gases/consumo', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { tipo_gas_id, quantidade_cilindros, setor_destino_id, troca_por_vazio, tecnico_nome, observacao } = req.body;
    const qtd_baixa = Number(quantidade_cilindros || 1);
    const v_setor_id = setor_destino_id && setor_destino_id !== "" ? Number(setor_destino_id) : null;
    const retornouVazio = troca_por_vazio === true || troca_por_vazio === 'true' || troca_por_vazio === 1;
    const obsSanitizada = observacao ? String(observacao).trim().slice(0, 500) : "Envio de cilindro para setor.";

    if (!tipo_gas_id || qtd_baixa <= 0) {
        return res.status(400).json({ error: "Selecione o gás e informe uma quantidade válida." });
    }

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        conn.query("SELECT quantidade_atual, valor_ultimo_cilindro FROM gases_estoque WHERE id = ?", [Number(tipo_gas_id)], (errCheck, results) => {
            if (errCheck || results.length === 0) {
                return conn.rollback(() => { conn.release(); res.status(404).json({ error: "Gás não localizado." }); });
            }

            const estoque = results[0];
            if (estoque.quantidade_atual < qtd_baixa) {
                return conn.rollback(() => {
                    conn.release();
                    res.status(400).json({ error: `Estoque insuficiente! Saldo cheio na central: ${estoque.quantidade_atual} cilindros.` });
                });
            }

            const sqlEstoque = retornouVazio
                ? "UPDATE gases_estoque SET quantidade_atual = quantidade_atual - ?, quantidade_vazios = quantidade_vazios + ? WHERE id = ?"
                : "UPDATE gases_estoque SET quantidade_atual = quantidade_atual - ? WHERE id = ?";
            const paramsEstoque = retornouVazio ? [qtd_baixa, qtd_baixa, Number(tipo_gas_id)] : [qtd_baixa, Number(tipo_gas_id)];

            conn.query(sqlEstoque, paramsEstoque, (errUp) => {
                if (errUp) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });

                const logObs = retornouVazio ? `[TROCA 1x1 COM CASCO VAZIO] ${obsSanitizada}` : obsSanitizada;
                const queryHist = `
                    INSERT INTO gases_movimentacoes 
                    (tipo_gas_id, tipo_movimentacao, quantidade_cilindros, valor_unitario_cilindro, setor_destino_id, tecnico_responsavel, observacao, data_movimentacao) 
                    VALUES (?, 'Saida', ?, ?, ?, ?, ?, NOW())
                `;
                conn.query(
                    queryHist,
                    [Number(tipo_gas_id), qtd_baixa, estoque.valor_ultimo_cilindro || 0, v_setor_id, tecnico_nome || 'Técnico', logObs],
                    (errHist) => {
                        if (errHist) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHist.message }); });

                        conn.commit((errCommit) => {
                            if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                            conn.release();
                            res.json({ message: "Envio/baixa de cilindro registrada com sucesso!" });
                        });
                    }
                );
            });
        });
    });
});

// 7. Retorno de Casco Vazio de Setor para a Central
app.post('/api/gases/retorno-vazio', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { tipo_gas_id, quantidade_cilindros, setor_origem_id, tecnico_nome, observacao } = req.body;
    const qtd = Number(quantidade_cilindros || 1);
    if (!tipo_gas_id || qtd <= 0) return res.status(400).json({ error: "Dados inválidos." });

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        conn.query("UPDATE gases_estoque SET quantidade_vazios = quantidade_vazios + ? WHERE id = ?", [qtd, Number(tipo_gas_id)], (errUp) => {
            if (errUp) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });

            const queryHist = `
                INSERT INTO gases_movimentacoes 
                (tipo_gas_id, tipo_movimentacao, quantidade_cilindros, valor_unitario_cilindro, setor_destino_id, tecnico_responsavel, observacao, data_movimentacao) 
                VALUES (?, 'Retorno_Vazio', ?, 0, ?, ?, ?, NOW())
            `;
            conn.query(
                queryHist,
                [Number(tipo_gas_id), qtd, setor_origem_id ? Number(setor_origem_id) : null, tecnico_nome || 'Técnico', observacao || 'Recolhimento de casco vazio do setor'],
                (errHist) => {
                    if (errHist) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHist.message }); });

                    conn.commit((errCommit) => {
                        if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                        conn.release();
                        res.json({ message: "Casco vazio recolhido para a central!" });
                    });
                }
            );
        });
    });
});

// 8. Histórico de Movimentações
app.get('/api/gases/historico', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const query = `
        SELECT m.*, 
               g.tipo_gas, 
               g.capacidade_cilindro,
               s.nome AS setor_nome,
               COALESCE(f.nome_fantasia, f.razao_social) AS fornecedor_nome,
               (m.quantidade_cilindros * m.valor_unitario_cilindro) AS custo_total_movimentacao
        FROM gases_movimentacoes m
        JOIN gases_estoque g ON m.tipo_gas_id = g.id
        LEFT JOIN setores s ON m.setor_destino_id = s.id
        LEFT JOIN fornecedores f ON m.fornecedor_id = f.id
        ORDER BY m.data_movimentacao DESC, m.id DESC
        LIMIT 100
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results || []);
    });
});

// 9. Estornar Movimentação Lançada por Engano
app.delete('/api/gases/movimentacoes/:id', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        conn.query("SELECT * FROM gases_movimentacoes WHERE id = ?", [id], (errSel, rows) => {
            if (errSel || rows.length === 0) {
                return conn.rollback(() => { conn.release(); res.status(404).json({ error: "Movimentação não encontrada." }); });
            }

            const mov = rows[0];
            let sqlEstorno = null;
            if (mov.tipo_movimentacao === 'Entrada') {
                sqlEstorno = "UPDATE gases_estoque SET quantidade_atual = GREATEST(0, quantidade_atual - ?) WHERE id = ?";
            } else if (mov.tipo_movimentacao === 'Saida') {
                sqlEstorno = "UPDATE gases_estoque SET quantidade_atual = quantidade_atual + ?, quantidade_vazios = GREATEST(0, quantidade_vazios - ?) WHERE id = ?";
            } else if (mov.tipo_movimentacao === 'Retorno_Vazio') {
                sqlEstorno = "UPDATE gases_estoque SET quantidade_vazios = GREATEST(0, quantidade_vazios - ?) WHERE id = ?";
            }

            const paramsEstorno = mov.tipo_movimentacao === 'Saida'
                ? [mov.quantidade_cilindros, mov.quantidade_cilindros, mov.tipo_gas_id]
                : [mov.quantidade_cilindros, mov.tipo_gas_id];

            conn.query(sqlEstorno, paramsEstorno, (errUp) => {
                if (errUp) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });

                conn.query("DELETE FROM gases_movimentacoes WHERE id = ?", [id], (errDel) => {
                    if (errDel) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errDel.message }); });

                    conn.commit((errCommit) => {
                        if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                        conn.release();
                        res.json({ message: "Movimentação estornada e saldo recalculado!" });
                    });
                });
            });
        });
    });
});

// =========================================================================
// MÓDULO: SOLICITAÇÕES & REQUISIÇÕES DE COMPRAS (INTEGRADO A ESTOQUE, NF E BOLETOS)
// =========================================================================

// 0. Listar itens do catálogo de estoque para o select do modal
app.get('/api/itens-estoque', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const query = `
        SELECT id, nome, descricao, quantidade, valor_unitario, referencia, tipo 
        FROM itens_estoque 
        ORDER BY nome ASC
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results || []);
    });
});

// 1. Listar todas as solicitações (com meio de pagamento autorizado, finalidade, OS e NF)
app.get('/api/solicitacoes-compra', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const query = `
        SELECT 
            sc.*, 
            s.nome AS setor_nome,
            sp.nome AS setor_pai_nome,
            CONCAT_WS(' > ', sav.nome, sp.nome, s.nome) AS setor_completo,
            f.nome_fantasia AS fornecedor_nome, 
            e.nome AS equipamento_nome, e.patrimonio AS equipamento_patrimonio,
            u.nome AS solicitante_nome,
            uf.nome AS aprovador_financeiro_nome,
            fp.nome AS forma_pagamento_nome,
            fp.tipo AS forma_pagamento_tipo,
            fp.ultimos_digitos AS forma_pagamento_digitos,
            IFNULL(sc.nota_fiscal_numero, nf.numero_nf) AS nota_fiscal_numero,
            nf.valor_total AS nf_valor_total,
            nf.url_danfe AS nf_url_danfe,
            nf.status AS nf_status,
            (SELECT COUNT(*) FROM solicitacoes_compra_anexos sca WHERE sca.solicitacao_id = sc.id) AS total_anexos,
            (SELECT COUNT(*) FROM boletos b WHERE b.nota_fiscal_id = nf.id) AS total_boletos,
            (SELECT COUNT(*) FROM boletos b WHERE b.nota_fiscal_id = nf.id AND b.status_pagamento != 'Pago' AND b.data_vencimento < CURDATE()) AS boletos_atrasados,
            (SELECT COUNT(*) FROM boletos b WHERE b.nota_fiscal_id = nf.id AND b.status_pagamento != 'Pago' AND b.data_vencimento BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 5 DAY)) AS boletos_vencendo_breve,
            (SELECT MIN(b.data_vencimento) FROM boletos b WHERE b.nota_fiscal_id = nf.id AND b.status_pagamento != 'Pago') AS proximo_vencimento_boleto,
            (SELECT COUNT(*) FROM solicitacoes_compra_itens sci WHERE sci.solicitacao_id = sc.id) AS total_itens,
            (SELECT IFNULL(SUM(sci.quantidade * sci.valor_estimado), 0) FROM solicitacoes_compra_itens sci WHERE sci.solicitacao_id = sc.id) AS valor_total_calculado,
            (
                SELECT JSON_ARRAYAGG(
                    JSON_OBJECT(
                        'id', sci.id,
                        'insumo_id', sci.insumo_id,
                        'descricao', sci.descricao,
                        'quantidade', sci.quantidade,
                        'valor_estimado', sci.valor_estimado,
                        'valor_unitario_real', sci.valor_unitario_real,
                        'subtotal', (sci.quantidade * sci.valor_estimado)
                    )
                )
                FROM solicitacoes_compra_itens sci
                WHERE sci.solicitacao_id = sc.id
            ) AS itens_json
        FROM solicitacoes_compra sc
        LEFT JOIN setores s ON sc.setor_id = s.id
        LEFT JOIN setores sp ON s.setor_pai_id = sp.id
        LEFT JOIN setores sav ON sp.setor_pai_id = sav.id
        LEFT JOIN fornecedores f ON sc.fornecedor_id = f.id
        LEFT JOIN equipamentos e ON sc.equipamento_id = e.id
        LEFT JOIN usuarios u ON sc.solicitante_id = u.id
        LEFT JOIN usuarios uf ON sc.user_financeiro_id = uf.id
        LEFT JOIN formas_pagamento fp ON sc.forma_pagamento_id = fp.id
        LEFT JOIN notas_fiscais nf ON sc.nota_fiscal_id = nf.id
        ORDER BY sc.id DESC
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        
        const formatados = (results || []).map(r => {
            let itens = [];
            try {
                itens = typeof r.itens_json === 'string' ? JSON.parse(r.itens_json) : (r.itens_json || []);
            } catch (e) { itens = []; }
            return { ...r, itens };
        });

        res.json(formatados);
    });
});

// 2. Detalhes de 1 solicitação (para edição e impressão A4)
app.get('/api/solicitacoes-compra/:id', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const { id } = req.params;

    const queryHeader = `
        SELECT 
            sc.*, 
            s.nome AS setor_nome,
            sp.nome AS setor_pai_nome,
            CONCAT_WS(' > ', sav.nome, sp.nome, s.nome) AS setor_completo,
            f.nome_fantasia AS fornecedor_nome, f.cnpj AS fornecedor_cnpj, f.telefone AS fornecedor_telefone,
            e.nome AS equipamento_nome, e.patrimonio AS equipamento_patrimonio, e.modelo AS equipamento_modelo,
            u.nome AS solicitante_nome,
            uf.nome AS aprovador_financeiro_nome,
            fp.nome AS forma_pagamento_nome,
            fp.tipo AS forma_pagamento_tipo,
            IFNULL(sc.nota_fiscal_numero, nf.numero_nf) AS nota_fiscal_numero, nf.chave_acesso AS nota_fiscal_chave
        FROM solicitacoes_compra sc
        LEFT JOIN setores s ON sc.setor_id = s.id
        LEFT JOIN setores sp ON s.setor_pai_id = sp.id
        LEFT JOIN setores sav ON sp.setor_pai_id = sav.id
        LEFT JOIN fornecedores f ON sc.fornecedor_id = f.id
        LEFT JOIN equipamentos e ON sc.equipamento_id = e.id
        LEFT JOIN usuarios u ON sc.solicitante_id = u.id
        LEFT JOIN usuarios uf ON sc.user_financeiro_id = uf.id
        LEFT JOIN formas_pagamento fp ON sc.forma_pagamento_id = fp.id
        LEFT JOIN notas_fiscais nf ON sc.nota_fiscal_id = nf.id
        WHERE sc.id = ?
    `;

    db.query(queryHeader, [id], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        if (results.length === 0) return res.status(404).json({ error: "Solicitação não encontrada." });

        const solicitacao = results[0];

        db.query("SELECT * FROM solicitacoes_compra_itens WHERE solicitacao_id = ?", [id], (errItens, itens) => {
            if (errItens) return res.status(500).json({ error: errItens.message });
            solicitacao.itens = itens || [];
            res.json(solicitacao);
        });
    });
});

// 3. Criar Nova Solicitação (com finalidade: Estoque | Aplicacao_Direta_OS | Ativo_Patrimonial)
app.post('/api/solicitacoes-compra', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const {
        setor_id, fornecedor_id, equipamento_id, chamado_id, solicitante_id,
        urgencia, finalidade, motivo, itens, nota_fiscal_id, orcamento_externo_id
    } = req.body;

    if (!solicitante_id || !motivo || !itens || itens.length === 0) {
        return res.status(400).json({ error: "Preencha a justificativa e adicione ao menos 1 item na solicitação." });
    }

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        const v_setor = setor_id && setor_id !== "" ? Number(setor_id) : null;
        const v_fornecedor = fornecedor_id && fornecedor_id !== "" ? Number(fornecedor_id) : null;
        const v_equip = equipamento_id && equipamento_id !== "" ? Number(equipamento_id) : null;
        const v_chamado = chamado_id && chamado_id !== "" ? Number(chamado_id) : null;
        const v_nf = nota_fiscal_id && nota_fiscal_id !== "" ? Number(nota_fiscal_id) : null;
        const v_orc = orcamento_externo_id && orcamento_externo_id !== "" ? Number(orcamento_externo_id) : null;
        const v_finalidade = ['Estoque', 'Aplicacao_Direta_OS', 'Ativo_Patrimonial'].includes(finalidade)
            ? finalidade
            : (v_chamado ? 'Aplicacao_Direta_OS' : 'Estoque');

        const queryHeader = `
            INSERT INTO solicitacoes_compra 
            (setor_id, fornecedor_id, equipamento_id, chamado_id, solicitante_id, urgencia, finalidade, motivo, nota_fiscal_id, orcamento_externo_id, status, estoque_alimentado, data_solicitacao) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pendente', 0, NOW())
        `;

        conn.query(queryHeader, [v_setor, v_fornecedor, v_equip, v_chamado, Number(solicitante_id), urgencia || 'Média', v_finalidade, motivo.trim(), v_nf, v_orc], (errIns, resultIns) => {
            if (errIns) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errIns.message }); });

            const solicitacaoId = resultIns.insertId;

            const queryItem = `INSERT INTO solicitacoes_compra_itens (solicitacao_id, insumo_id, descricao, quantidade, valor_estimado) VALUES ?`;
            const valuesItens = itens.map(item => [
                solicitacaoId,
                item.insumo_id ? Number(item.insumo_id) : null,
                item.descricao.trim(),
                Number(item.quantidade || 1),
                Number(String(item.valor_estimado || 0).replace(',', '.'))
            ]);

            conn.query(queryItem, [valuesItens], (errItens) => {
                if (errItens) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errItens.message }); });

                if (v_chamado) {
                    const descItens = itens.map(i => `${i.quantidade}x ${i.descricao}`).join(', ');
                    const msgHistOs = `[🛒 COMPRA SOLICITADA] Gerada Ordem de Compra #${solicitacaoId} (${descItens}). Finalidade: ${v_finalidade} | Urgência: ${urgencia || 'Média'}.`;
                    const qHist = `INSERT INTO chamados_historico (chamado_id, tecnico_nome, texto_historico, status_momento, data_registro) VALUES (?, 'Sistema', ?, 'Em Atendimento', NOW())`;

                    conn.query(qHist, [v_chamado, msgHistOs], (errHist) => {
                        if (errHist) console.error("⚠️ Falha ao registrar histórico de compra na OS:", errHist.message);

                        conn.commit((errCommit) => {
                            if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                            conn.release();
                            res.status(201).json({ message: "Solicitação de compra gerada e vinculada à OS com sucesso! 🛒📋", id: solicitacaoId });
                        });
                    });
                } else {
                    conn.commit((errCommit) => {
                        if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                        conn.release();
                        res.status(201).json({ message: "Solicitação de compra gerada com sucesso! 🛒📋", id: solicitacaoId });
                    });
                }
            });
        });
    });
});

// 4. Editar Solicitação
app.put('/api/solicitacoes-compra/:id', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { id } = req.params;
    const {
        setor_id, fornecedor_id, equipamento_id, chamado_id, urgencia,
        finalidade, motivo, itens, nota_fiscal_id, orcamento_externo_id,
        forma_pagamento_id, parcelas
    } = req.body;

    if (!motivo || !itens || itens.length === 0) {
        return res.status(400).json({ error: "Informe o motivo e ao menos 1 item." });
    }

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        const v_setor = setor_id && setor_id !== "" ? Number(setor_id) : null;
        const v_fornecedor = fornecedor_id && fornecedor_id !== "" ? Number(fornecedor_id) : null;
        const v_equip = equipamento_id && equipamento_id !== "" ? Number(equipamento_id) : null;
        const v_chamado = chamado_id && chamado_id !== "" ? Number(chamado_id) : null;
        const v_nf = nota_fiscal_id && nota_fiscal_id !== "" ? Number(nota_fiscal_id) : null;
        const v_orc = orcamento_externo_id && orcamento_externo_id !== "" ? Number(orcamento_externo_id) : null;
        const v_fp = forma_pagamento_id && forma_pagamento_id !== "" ? Number(forma_pagamento_id) : null;
        const v_parcelas = parcelas ? Math.max(1, Number(parcelas)) : 1;
        const v_finalidade = ['Estoque', 'Aplicacao_Direta_OS', 'Ativo_Patrimonial'].includes(finalidade) ? finalidade : 'Estoque';

        const queryHeader = `
            UPDATE solicitacoes_compra 
            SET setor_id = ?, fornecedor_id = ?, equipamento_id = ?, chamado_id = ?, urgencia = ?, finalidade = ?,
                motivo = ?, nota_fiscal_id = ?, orcamento_externo_id = ?,
                forma_pagamento_id = COALESCE(?, forma_pagamento_id), parcelas = ?
            WHERE id = ?
        `;

        conn.query(queryHeader, [v_setor, v_fornecedor, v_equip, v_chamado, urgencia || 'Média', v_finalidade, motivo.trim(), v_nf, v_orc, v_fp, v_parcelas, id], (errUp) => {
            if (errUp) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });

            conn.query("DELETE FROM solicitacoes_compra_itens WHERE solicitacao_id = ?", [id], (errDel) => {
                if (errDel) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errDel.message }); });

                const queryItem = `INSERT INTO solicitacoes_compra_itens (solicitacao_id, insumo_id, descricao, quantidade, valor_estimado) VALUES ?`;
                const valuesItens = itens.map(item => [
                    Number(id),
                    item.insumo_id ? Number(item.insumo_id) : null,
                    item.descricao.trim(),
                    Number(item.quantidade || 1),
                    Number(String(item.valor_estimado || 0).replace(',', '.'))
                ]);

                conn.query(queryItem, [valuesItens], (errItens) => {
                    if (errItens) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errItens.message }); });

                    conn.commit((errCommit) => {
                        if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                        conn.release();
                        res.json({ message: "Solicitação atualizada com sucesso!" });
                    });
                });
            });
        });
    });
});

// 5. Alterar Status (Autorização Financeira com Meio de Pagamento + Trava Orçamentária + Segregação)
app.patch('/api/solicitacoes-compra/:id/status', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;
    const {
        status, usuario_id, valor_real, nota_fiscal_numero,
        alimentar_estoque, forma_pagamento_id, parcelas, observacao_financeiro
    } = req.body;

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        const sqlSelect = `
            SELECT sc.*, f.nome_fantasia AS fornecedor_nome,
                   (SELECT IFNULL(SUM(sci.quantidade * sci.valor_estimado), 0)
                    FROM solicitacoes_compra_itens sci WHERE sci.solicitacao_id = sc.id) AS total_estimado
            FROM solicitacoes_compra sc
            LEFT JOIN fornecedores f ON sc.fornecedor_id = f.id
            WHERE sc.id = ? FOR UPDATE
        `;

        conn.query(sqlSelect, [id], (errSol, resSol) => {
            if (errSol || resSol.length === 0) {
                return conn.rollback(() => { conn.release(); res.status(errSol ? 500 : 404).json({ error: errSol ? errSol.message : "Solicitação não encontrada." }); });
            }

            const dadosSol = resSol[0];
            const chamadoVinculadoId = dadosSol.chamado_id;
            const equipamentoVinculadoId = dadosSol.equipamento_id;
            const nfIdVinculada = dadosSol.nota_fiscal_id;
            const jaAlimentou = Number(dadosSol.estoque_alimentado) === 1;

            const ehFinalidadeEstoque = (dadosSol.finalidade || 'Estoque') === 'Estoque';
            const deveAlimentarAgora = (status === 'Entregue' || status === 'Comprado')
                && (alimentar_estoque !== undefined ? Boolean(alimentar_estoque) : ehFinalidadeEstoque)
                && !jaAlimentou;

            const valorRealNumerico = valor_real !== undefined && valor_real !== null && valor_real !== ''
                ? Number(String(valor_real).replace(',', '.'))
                : null;

            // TRAVA 2: Validação de teto orçamentário (+10% exige 'admin')
            if (valorRealNumerico !== null && valorRealNumerico > 0) {
                const checkAlcada = validarAlcadaOrcamentaria(
                    req.headers['x-usuario-nivel'],
                    dadosSol.total_estimado,
                    valorRealNumerico
                );
                if (!checkAlcada.permitido) {
                    return conn.rollback(() => { conn.release(); res.status(422).json({ error: checkAlcada.mensagem }); });
                }
            }

            let campos = ['status = ?'];
            let params = [status];

            if (valorRealNumerico !== null) {
                campos.push('valor_real = ?');
                params.push(valorRealNumerico);
            }

            if (nota_fiscal_numero !== undefined && nota_fiscal_numero !== null) {
                campos.push('nota_fiscal_numero = ?');
                params.push(String(nota_fiscal_numero).trim());
            }

            if (forma_pagamento_id !== undefined && forma_pagamento_id !== null && forma_pagamento_id !== '') {
                campos.push('forma_pagamento_id = ?');
                params.push(Number(forma_pagamento_id));
            }

            if (parcelas !== undefined && parcelas !== null && parcelas !== '') {
                campos.push('parcelas = ?');
                params.push(Math.max(1, Number(parcelas)));
            }

            if (observacao_financeiro !== undefined && observacao_financeiro !== null) {
                campos.push('observacao_financeiro = ?');
                params.push(String(observacao_financeiro).trim());
            }

            if (deveAlimentarAgora) {
                campos.push('estoque_alimentado = 1');
            }

            if (status === 'Aprovado' || status === 'Negado') {
                campos.push('user_financeiro_id = ?', 'data_financeiro = NOW()');
                params.push(usuario_id || 1);
            }

            params.push(id);
            const queryUpdate = `UPDATE solicitacoes_compra SET ${campos.join(', ')} WHERE id = ?`;

            conn.query(queryUpdate, params, (errUp) => {
                if (errUp) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });

                const apropriarCustoOsEAtivo = (callbackAprop) => {
                    if ((status === 'Entregue' || status === 'Comprado') && chamadoVinculadoId) {
                        const custoParaOS = valorRealNumerico || Number(dadosSol.valor_real || 0);
                        if (custoParaOS > 0) {
                            conn.query(
                                `UPDATE chamados 
                                 SET custo_servico = GREATEST(COALESCE(custo_servico, 0), ?),
                                     fornecedor_id = COALESCE(?, fornecedor_id),
                                     nf_referencia = COALESCE(NULLIF(?, ''), nf_referencia)
                                 WHERE id = ?`,
                                [custoParaOS, dadosSol.fornecedor_id, nota_fiscal_numero || '', chamadoVinculadoId]
                            );
                        }

                        if (equipamentoVinculadoId && custoParaOS > 0) {
                            const descEquip = `[COMPRA / PEÇA APLICADA] OC #${id}${nota_fiscal_numero ? ` (NF #${nota_fiscal_numero})` : ''} — Valor: R$ ${custoParaOS.toFixed(2)}.`;
                            conn.query(
                                `INSERT INTO equipamentos_historico (equipamento_id, status_anterior, status_novo, descricao_log, tecnico_nome, data_movimentacao)
                                 VALUES (?, 'Em Manutenção', 'Em Manutenção', ?, 'Compras / Financeiro', NOW())`,
                                [equipamentoVinculadoId, descEquip]
                            );
                        }
                    }
                    callbackAprop();
                };

                const finalizarTransacao = (msgEstoque) => {
                    apropriarCustoOsEAtivo(() => {
                        if (chamadoVinculadoId && (status === 'Aprovado' || status === 'Entregue' || status === 'Comprado')) {
                            const nfTexto = nota_fiscal_numero ? ` (NF: #${nota_fiscal_numero})` : '';
                            const valTexto = valorRealNumerico ? ` | Valor: R$ ${valorRealNumerico.toFixed(2)}` : '';
                            const msgAvisoOS = status === 'Aprovado'
                                ? `✅ [COMPRA AUTORIZADA] A Ordem de Compra #${id} foi autorizada pelo Financeiro${valTexto}.`
                                : `🔔 [MATERIAL COMPRADO / ENTREGUE] Pedido #${id}${nfTexto}${valTexto} (${msgEstoque}).`;

                            conn.query(
                                `INSERT INTO chamados_historico (chamado_id, tecnico_nome, texto_historico, status_momento, data_registro) VALUES (?, 'Compras / Financeiro', ?, 'Em Atendimento', NOW())`,
                                [chamadoVinculadoId, msgAvisoOS],
                                (errAviso) => {
                                    if (errAviso) console.error("⚠️ Falha ao injetar aviso na OS:", errAviso.message);

                                    conn.commit((errCommit) => {
                                        if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                                        conn.release();
                                        res.json({ message: `Status atualizado para ${status} e OS #${chamadoVinculadoId} notificada! ✅` });
                                    });
                                }
                            );
                        } else {
                            conn.commit((errCommit) => {
                                if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                                conn.release();
                                res.json({ message: `Status alterado para ${status} (${msgEstoque}).` });
                            });
                        }
                    });
                };

                if (deveAlimentarAgora) {
                    conn.query("SELECT * FROM solicitacoes_compra_itens WHERE solicitacao_id = ?", [id], (errItens, itensPedido) => {
                        if (errItens) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errItens.message }); });

                        if (!itensPedido || itensPedido.length === 0) {
                            return finalizarTransacao("sem itens para creditar");
                        }

                        let index = 0;
                        const processarProximoItem = () => {
                            if (index >= itensPedido.length) {
                                return finalizarTransacao("estoque alimentado com sucesso");
                            }

                            const itemAtual = itensPedido[index];
                            const qtd = Number(itemAtual.quantidade || 1);
                            const vUnit = Number(itemAtual.valor_unitario_real || itemAtual.valor_estimado || 0);

                            const creditarEntradaNoItem = (idItemEstoque) => {
                                const sqlEntrada = `
                                    INSERT INTO itens_estoque_entradas 
                                    (item_id, quantidade, valor_unitario, num_nota, nota_fiscal_id, data_entrada)
                                    VALUES (?, ?, ?, ?, ?, NOW())
                                `;
                                conn.query(sqlEntrada, [
                                    idItemEstoque,
                                    qtd,
                                    vUnit,
                                    nota_fiscal_numero ? String(nota_fiscal_numero).trim() : `OC #${id}`,
                                    nfIdVinculada || null
                                ], (errEntrada) => {
                                    if (errEntrada) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errEntrada.message }); });

                                    index++;
                                    processarProximoItem();
                                });
                            };

                            if (itemAtual.insumo_id) {
                                const sqlEstoque = `
                                    UPDATE itens_estoque 
                                    SET quantidade = quantidade + ?,
                                        valor_unitario = IF(? > 0, ?, valor_unitario),
                                        data_atualizacao = NOW()
                                    WHERE id = ?
                                `;
                                conn.query(sqlEstoque, [qtd, vUnit, vUnit, Number(itemAtual.insumo_id)], (errEst) => {
                                    if (errEst) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errEst.message }); });
                                    creditarEntradaNoItem(Number(itemAtual.insumo_id));
                                });
                            } else {
                                const sqlNovoItem = `
                                    INSERT INTO itens_estoque (nome, descricao, quantidade, valor_unitario, estoque_minimo, data_cadastro, data_atualizacao)
                                    VALUES (?, ?, ?, ?, 5, NOW(), NOW())
                                `;
                                conn.query(sqlNovoItem, [itemAtual.descricao.trim(), 'Cadastrado automaticamente via OC #' + id, qtd, vUnit], (errInsItem, resInsItem) => {
                                    if (errInsItem) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errInsItem.message }); });

                                    const novoItemId = resInsItem.insertId;

                                    conn.query("UPDATE solicitacoes_compra_itens SET insumo_id = ? WHERE id = ?", [novoItemId, itemAtual.id], () => {
                                        creditarEntradaNoItem(novoItemId);
                                    });
                                });
                            }
                        };

                        processarProximoItem();
                    });
                } else {
                    const infoTrava = !ehFinalidadeEstoque
                        ? "aplicação direta em OS/Ativo (sem entrada em prateleira)"
                        : jaAlimentou
                        ? "estoque já havia sido creditado anteriormente — duplicidade evitada"
                        : "sem movimentação de estoque";
                    finalizarTransacao(infoTrava);
                }
            });
        });
    });
});

// 6. Excluir Solicitação
app.delete('/api/solicitacoes-compra/:id', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        conn.query("DELETE FROM solicitacoes_compra_itens WHERE solicitacao_id = ?", [id], (errItens) => {
            if (errItens) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errItens.message }); });

            conn.query("DELETE FROM solicitacoes_compra_anexos WHERE solicitacao_id = ?", [id], (errAnexos) => {
                if (errAnexos) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errAnexos.message }); });

                conn.query("DELETE FROM solicitacoes_compra WHERE id = ?", [id], (errSol) => {
                    if (errSol) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errSol.message }); });

                    conn.commit((errCommit) => {
                        if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                        conn.release();
                        res.json({ message: "Solicitação e anexos excluídos com sucesso!" });
                    });
                });
            });
        });
    });
});

// 7. Listar anexos de uma solicitação de compra
app.get('/api/solicitacoes-compra/:id/anexos', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const { id } = req.params;
    const query = `
        SELECT id, solicitacao_id, arquivo_nome, nome_original, data_upload 
        FROM solicitacoes_compra_anexos 
        WHERE solicitacao_id = ? 
        ORDER BY id DESC
    `;
    db.query(query, [id], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results || []);
    });
});

// 8. Upload de múltiplos arquivos/cotações (PDF ou Imagens)
app.post('/api/solicitacoes-compra/:id/anexos', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), uploadDocumento.array('arquivos', 5), (req, res) => {
    const { id } = req.params;

    if (!req.files || req.files.length === 0) {
        return res.status(400).json({ error: "Nenhum arquivo enviado." });
    }

    const values = req.files.map(file => [
        Number(id),
        file.originalname,
        `/uploads/${file.filename}`
    ]);

    const query = `INSERT INTO solicitacoes_compra_anexos (solicitacao_id, nome_original, arquivo_nome) VALUES ?`;

    db.query(query, [values], (err, result) => {
        if (err) {
            console.error("❌ Erro ao anexar cotações na compra:", err.message);
            return res.status(500).json({ error: err.message });
        }
        res.status(201).json({ 
            message: `${req.files.length} anexo(s) adicionado(s) com sucesso! 📎📄`, 
            total_adicionados: req.files.length 
        });
    });
});

// 9. Excluir anexo da solicitação
app.delete('/api/solicitacoes-compra/anexos/:anexo_id', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { anexo_id } = req.params;
    db.query("DELETE FROM solicitacoes_compra_anexos WHERE id = ?", [anexo_id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: "Anexo removido com sucesso!" });
    });
});

// ==========================================
// 🚚 MÓDULO INTEGRADO: SAÍDA E RETORNO DE MANUTENÇÃO EXTERNA
// ==========================================

// 1. REGISTRAR SAÍDA EXTERNA (AMARRADA COM OS E ORÇAMENTOS)
app.post('/api/equipamentos/:id/saida-externa', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { id } = req.params;
    const { fornecedor_id, tecnico_nome, descricao_motivo, data_previsao_retorno } = req.body;

    if (!fornecedor_id || !descricao_motivo) {
        return res.status(400).json({ error: "Selecione o fornecedor e informe o motivo da saída externa." });
    }

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        // 1. Busca fornecedor
        conn.query("SELECT COALESCE(nome_fantasia, razao_social) AS nome FROM fornecedores WHERE id = ?", [fornecedor_id], (errForn, resForn) => {
            if (errForn || resForn.length === 0) {
                return conn.rollback(() => { conn.release(); res.status(400).json({ error: "Fornecedor não localizado." }); });
            }

            const nomeFornecedor = resForn[0].nome;
            const logTexto = `[SAÍDA EXTERNA] Enviado para ${nomeFornecedor}. Motivo: ${descricao_motivo}${data_previsao_retorno ? ` | Previsão Retorno: ${data_previsao_retorno}` : ''}`;

            // 2. Busca dados do equipamento
            conn.query("SELECT id, nome, setor_id, status FROM equipamentos WHERE id = ?", [id], (errEquip, resEquip) => {
                if (errEquip || resEquip.length === 0) {
                    return conn.rollback(() => { conn.release(); res.status(404).json({ error: "Equipamento não localizado." }); });
                }

                const equip = resEquip[0];
                const statusAnterior = equip.status;

                // 3. Atualiza o status do equipamento para 'Em Manutenção'
                conn.query("UPDATE equipamentos SET status = 'Em Manutenção' WHERE id = ?", [id], (errUp) => {
                    if (errUp) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });

                    // 4. Insere no histórico patrimonial do equipamento
                    const queryHist = `
                        INSERT INTO equipamentos_historico 
                        (equipamento_id, status_anterior, status_novo, descricao_log, tecnico_nome, data_movimentacao) 
                        VALUES (?, ?, 'Em Manutenção', ?, ?, NOW())
                    `;

                    conn.query(queryHist, [id, statusAnterior, logTexto, tecnico_nome || 'Técnico'], (errHist) => {
                        if (errHist) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHist.message }); });

                        // 5. Verifica se já existe OS aberta para amarrar
                        const queryBuscaOS = `
                            SELECT id FROM chamados 
                            WHERE equipamento_id = ? 
                              AND status NOT IN ('Concluído', 'Cancelado')
                            ORDER BY id DESC LIMIT 1
                        `;

                        conn.query(queryBuscaOS, [id], (errOS, chamadosAbertos) => {
                            if (errOS) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errOS.message }); });

                            const finalizarOperacao = (chamadoId) => {
                                // Atualiza a OS para 'Aguardando Externa' e marca a flag
                                const queryUpOS = `
                                    UPDATE chamados 
                                    SET status = 'Aguardando Externa', 
                                        em_manutencao_externa = 1, 
                                        fornecedor_id = ? 
                                    WHERE id = ?
                                `;

                                conn.query(queryUpOS, [fornecedor_id, chamadoId], (errUpOS) => {
                                    if (errUpOS) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUpOS.message }); });

                                    // Registra a intervenção técnica na linha do tempo da OS
                                    const logChamado = `[ENVIADO PARA MANUTENÇÃO EXTERNA] Fornecedor: ${nomeFornecedor}. Motivo: ${descricao_motivo}`;
                                    const queryHistChamado = `
                                        INSERT INTO chamados_historico 
                                        (chamado_id, tecnico_nome, status_momento, texto_historico, data_registro) 
                                        VALUES (?, ?, 'Aguardando Externa', ?, NOW())
                                    `;

                                    conn.query(queryHistChamado, [chamadoId, tecnico_nome || 'Técnico', logChamado], (errHistCh) => {
                                        if (errHistCh) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHistCh.message }); });

                                        conn.commit((errCommit) => {
                                            if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                                            conn.release();
                                            return res.json({ 
                                                success: true,
                                                message: `Saída registrada com sucesso e vinculada à OS #${chamadoId}!`, 
                                                fornecedor: nomeFornecedor,
                                                chamado_id: chamadoId
                                            });
                                        });
                                    });
                                });
                            };

                            if (chamadosAbertos && chamadosAbertos.length > 0) {
                                // Vincula à OS existente
                                finalizarOperacao(chamadosAbertos[0].id);
                            } else {
                                // Cria nova OS automática para garantir rastreabilidade completa
                                const queryNovaOS = `
                                    INSERT INTO chamados 
                                    (equipamento_id, setor_id, titulo, descricao, solicitante, status, em_manutencao_externa, fornecedor_id, data_abertura)
                                    VALUES (?, ?, ?, ?, ?, 'Aguardando Externa', 1, ?, NOW())
                                `;
                                const tituloOS = `Manutenção Externa — ${equip.nome}`;

                                conn.query(queryNovaOS, [id, equip.setor_id, tituloOS, descricao_motivo, tecnico_nome || 'Engenharia Clínica', fornecedor_id], (errNova, resNova) => {
                                    if (errNova) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errNova.message }); });
                                    finalizarOperacao(resNova.insertId);
                                });
                            }
                        });
                    });
                });
            });
        });
    });
});

// 2. REGISTRAR RETORNO EXTERNO (ENCERRAMENTO SINCRONIZADO DE ATIVO E OS)
app.post('/api/equipamentos/:id/retorno-externo', permitirApenas(['admin', 'coordenador', 'tecnico']), uploadDocumento.single('laudo_tecnico'), (req, res) => {
    const { id } = req.params;
    const { numero_nf, valor_servico, observacao, tecnico_nome } = req.body;

    const url_laudo = req.file ? `/uploads/${req.file.filename}` : null;

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        conn.query("SELECT status, setor_id FROM equipamentos WHERE id = ?", [id], (errEquip, resEquip) => {
            if (errEquip || resEquip.length === 0) {
                return conn.rollback(() => { conn.release(); res.status(404).json({ error: "Equipamento não localizado." }); });
            }

            const statusAnterior = resEquip[0].status;
            const setorAtual = resEquip[0].setor_id;
            const novoStatus = setorAtual ? 'Ativo' : 'Reserva';

            let logTexto = `[RETORNO MANUTENÇÃO EXTERNA] Equipamento reativado. Status: ${novoStatus}.`;
            if (numero_nf && numero_nf.trim() !== '') logTexto += ` NF/Recibo: ${numero_nf}.`;
            if (valor_servico && Number(valor_servico) > 0) logTexto += ` Valor do Serviço: R$ ${Number(valor_servico).toFixed(2)}.`;
            if (observacao && observacao.trim() !== '') logTexto += ` Parecer Técnico: ${observacao}`;

            // 1. Atualiza status do equipamento
            conn.query("UPDATE equipamentos SET status = ? WHERE id = ?", [novoStatus, id], (errUp) => {
                if (errUp) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });

                // 2. Registra no histórico do equipamento
                const queryHist = `
                    INSERT INTO equipamentos_historico 
                    (equipamento_id, status_anterior, status_novo, descricao_log, tecnico_nome, data_movimentacao) 
                    VALUES (?, ?, ?, ?, ?, NOW())
                `;

                conn.query(queryHist, [id, statusAnterior, novoStatus, logTexto, tecnico_nome || 'Técnico'], (errHist) => {
                    if (errHist) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHist.message }); });

                    // Função auxiliar para fechar a OS externa vinculada
                    const processarFechamentoOS = () => {
                        const queryBuscaOS = `
                            SELECT id, custo_servico FROM chamados 
                            WHERE equipamento_id = ? 
                              AND (em_manutencao_externa = 1 OR status LIKE '%Externa%' OR status = 'Em Andamento')
                              AND status != 'Concluído'
                            ORDER BY id DESC LIMIT 1
                        `;

                        conn.query(queryBuscaOS, [id], (errOS, chamadosAtivos) => {
                            if (!errOS && chamadosAtivos && chamadosAtivos.length > 0) {
                                const osId = chamadosAtivos[0].id;
                                const custoAtual = Number(chamadosAtivos[0].custo_servico) || 0;
                                const custoFinal = Number(valor_servico) > 0 ? Number(valor_servico) : custoAtual;

                                // Conclui a OS e zera a flag de manutenção externa
                                conn.query(
                                    `UPDATE chamados 
                                     SET status = 'Concluído', 
                                         em_manutencao_externa = 0, 
                                         custo_servico = ?, 
                                         data_fechamento = NOW() 
                                     WHERE id = ?`,
                                    [custoFinal, osId]
                                );

                                // Registra o encerramento no histórico da OS
                                const logOS = `[RETORNO EXTERNO / CONCLUÍDO] Equipamento testado e liberado. ${observacao || ''} ${numero_nf ? `(NF: ${numero_nf})` : ''}`;
                                conn.query(
                                    `INSERT INTO chamados_historico (chamado_id, tecnico_nome, status_momento, texto_historico, arquivo_url, data_registro) 
                                     VALUES (?, ?, 'Concluído', ?, ?, NOW())`,
                                    [osId, tecnico_nome || 'Técnico', logOS, url_laudo]
                                );
                            }

                            conn.commit((errCommit) => {
                                if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                                conn.release();
                                return res.json({ message: "Retorno registrado com sucesso e Ordem de Serviço concluída!" });
                            });
                        });
                    };

                    // 3. Salva laudo em documentos (se houver)
                    if (url_laudo) {
                        const queryDoc = `
                            INSERT INTO documentos (nome_original, nome_armazenamento, url_arquivo, tipo_mimetype, equipamento_id, usuario_id) 
                            VALUES (?, ?, ?, ?, ?, 1)
                        `;
                        const valuesDoc = [
                            req.file.originalname,
                            req.file.filename,
                            url_laudo,
                            req.file.mimetype,
                            Number(id)
                        ];

                        conn.query(queryDoc, valuesDoc, (errDoc) => {
                            if (errDoc) console.error("⚠️ Falha ao registrar documento:", errDoc.message);
                            processarFechamentoOS();
                        });
                    } else {
                        processarFechamentoOS();
                    }
                });
            });
        });
    });
});

// INTEGRAÇÃO NOTAS FISCAIS -> ESTOQUE
app.post('/api/notas-fiscais/:id/itens', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;
    const { item_id, nome, referencia, descricao, local_estoque_id, quantidade, valor_unitario } = req.body;

    const qtd_entrada = Number(quantidade || 0);
    const v_unitario = Number(valor_unitario || 0);

    if (!id || qtd_entrada <= 0) {
        return res.status(400).json({ error: "Informe a Nota Fiscal e uma quantidade válida maior que zero." });
    }

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        conn.query("SELECT numero_nf FROM notas_fiscais WHERE id = ?", [id], (errNf, resNf) => {
            if (errNf || resNf.length === 0) {
                return conn.rollback(() => { 
                    conn.release(); 
                    res.status(404).json({ error: "Nota Fiscal não localizada no sistema." }); 
                });
            }

            const num_nota = resNf[0].numero_nf;

            const registrarEntradaEstoque = (idItemFinal) => {
                const queryHistEntrada = `
                    INSERT INTO itens_estoque_entradas 
                    (item_id, nota_fiscal_id, quantidade, valor_unitario, num_nota, data_entrada)
                    VALUES (?, ?, ?, ?, ?, NOW())
                `;

                conn.query(queryHistEntrada, [idItemFinal, id, qtd_entrada, v_unitario, num_nota], (errHist) => {
                    if (errHist) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHist.message }); });

                    conn.commit((errCommit) => {
                        if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                        conn.release();
                        res.json({ message: "Item e entrada no estoque lançados com sucesso! 📦🧾", item_id: idItemFinal });
                    });
                });
            };

            if (item_id && item_id !== "" && item_id !== "null") {
                const queryUpdateEstoque = `
                    UPDATE itens_estoque 
                    SET quantidade = quantidade + ?, 
                        valor_unitario = ?,
                        data_atualizacao = NOW()
                    WHERE id = ?
                `;

                conn.query(queryUpdateEstoque, [qtd_entrada, v_unitario, Number(item_id)], (errUp) => {
                    if (errUp) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });
                    registrarEntradaEstoque(Number(item_id));
                });
            } else {
                if (!nome || nome.trim() === "") {
                    return conn.rollback(() => {
                        conn.release();
                        res.status(400).json({ error: "Informe o nome do novo insumo para cadastrá-lo no estoque." });
                    });
                }

                const ref_limpa = referencia && referencia.trim() !== "" ? referencia.trim() : null;
                const v_local_estoque = local_estoque_id && local_estoque_id !== "null" ? Number(local_estoque_id) : null;

                const queryNovoItem = `
                    INSERT INTO itens_estoque 
                    (nome, referencia, descricao, quantidade, valor_unitario, data_cadastro, data_atualizacao, local_estoque_id) 
                    VALUES (?, ?, ?, ?, ?, NOW(), NOW(), ?)
                `;

                conn.query(queryNovoItem, [nome.trim(), ref_limpa, descricao || null, qtd_entrada, v_unitario, v_local_estoque], (errNovo, resNovo) => {
                    if (errNovo) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errNovo.message }); });
                    
                    const novoIdCriado = resNovo.insertId;
                    registrarEntradaEstoque(novoIdCriado);
                });
            }
        });
    });
});

app.get('/api/notas-fiscais/:id/itens', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;
    const query = `
        SELECT 
            nfi.id,
            nfi.item_id,
            nfi.solicitacao_compra_id,
            nfi.chamado_id,
            nfi.descricao_item,
            nfi.quantidade,
            nfi.valor_unitario,
            nfi.valor_total_item,
            i.nome AS item_nome,
            i.referencia
        FROM notas_fiscais_itens nfi
        LEFT JOIN itens_estoque i ON nfi.item_id = i.id
        WHERE nfi.nota_fiscal_id = ?
        ORDER BY nfi.id ASC
    `;

    db.query(query, [id], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        if (results && results.length > 0) {
            return res.json(results);
        }

        const queryLegacy = `
            SELECT e.id, e.item_id, e.quantidade, e.valor_unitario, e.data_entrada, e.num_nota,
                   i.nome AS item_nome, i.referencia, (e.quantidade * e.valor_unitario) AS valor_total_item
            FROM itens_estoque_entradas e
            JOIN itens_estoque i ON e.item_id = i.id
            WHERE e.nota_fiscal_id = ?
            ORDER BY e.data_entrada DESC
        `;
        db.query(queryLegacy, [id], (errLeg, resLeg) => {
            if (errLeg) return res.status(500).json({ error: errLeg.message });
            res.json(resLeg || []);
        });
    });
});

app.get('/api/estoque/:id/historico-entradas', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;
    const query = `
        SELECT e.id, e.quantidade, e.valor_unitario, e.num_nota, e.data_entrada,
               nf.id as nota_id, nf.numero_nf, f.nome_fantasia as fornecedor_nome
        FROM itens_estoque_entradas e
        LEFT JOIN notas_fiscais nf ON e.nota_fiscal_id = nf.id
        LEFT JOIN fornecedores f ON nf.fornecedor_id = f.id
        WHERE e.item_id = ?
        ORDER BY e.data_entrada DESC
    `;

    db.query(query, [id], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results || []);
    });
});

app.put('/api/estoque/:id', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { id } = req.params;
    const { nome, referencia, descricao, valor_unitario, estoque_minimo, local_estoque_id } = req.body;

    const query = `
        UPDATE itens_estoque 
        SET nome = ?, referencia = ?, descricao = ?, valor_unitario = ?, estoque_minimo = ?, local_estoque_id = ?, data_atualizacao = NOW()
        WHERE id = ?
    `;
    const values = [
        nome.trim(), 
        referencia ? referencia.trim() : null, 
        descricao || null, 
        Number(valor_unitario || 0), 
        Number(estoque_minimo || 0), 
        local_estoque_id ? Number(local_estoque_id) : null, 
        id
    ];

    db.query(query, values, (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: "Insumo atualizado com sucesso! 📦" });
    });
});

app.patch('/api/chamados/:id/reabrir', permitirApenas(['admin']), (req, res) => {
    const { id } = req.params;
    const { motivo_reabertura, usuario_nome } = req.body;

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        const queryUpdate = `
            UPDATE chamados 
            SET status = 'Aberto', 
                data_conclusao = NULL 
            WHERE id = ?
        `;

        conn.query(queryUpdate, [id], (errUp) => {
            if (errUp) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });

            const logTexto = `[🔄 CHAMADO REABERTO PELO ADMINISTRADOR] Motivo: ${motivo_reabertura || 'Reabertura solicitada pela administração.'}`;
            const queryHist = `
                INSERT INTO chamados_historico (chamado_id, tecnico_nome, texto_historico, status_momento, data_registro) 
                VALUES (?, ?, ?, 'Aberto', NOW())
            `;

            conn.query(queryHist, [id, usuario_nome || 'Administrador', logTexto], (errHist) => {
                if (errHist) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHist.message }); });

                conn.commit((errCommit) => {
                    if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                    conn.release();
                    res.json({ message: "Chamado reaberto com sucesso!" });
                });
            });
        });
    });
});

app.post('/api/estoque/:id/entrada-rapida', permitirApenas(['admin', 'coordenador']), (req, res) => {
  const { id } = req.params;
  const { quantidade_adicionada, novo_valor_unitario, num_nota } = req.body;

  const qtdAdicionar = Number(quantidade_adicionada || 0);
  const valorUnitario = Number(novo_valor_unitario || 0);

  if (!id || qtdAdicionar <= 0) {
    return res.status(400).json({ error: "Informe uma quantidade válida maior que zero." });
  }

  db.beginTransaction((err, conn) => {
    if (err) return res.status(500).json({ error: err.message });

    const queryUpdate = `
      UPDATE itens_estoque 
      SET quantidade = quantidade + ?,
          valor_unitario = IF(? > 0, ?, valor_unitario),
          data_atualizacao = NOW()
      WHERE id = ?
    `;

    conn.query(queryUpdate, [qtdAdicionar, valorUnitario, valorUnitario, id], (errUp) => {
      if (errUp) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });

      const queryHist = `
        INSERT INTO itens_estoque_entradas (item_id, quantidade, valor_unitario, num_nota, data_entrada)
        VALUES (?, ?, ?, ?, NOW())
      `;

      conn.query(queryHist, [id, qtdAdicionar, valorUnitario, num_nota || null], (errHist) => {
        if (errHist) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHist.message }); });

        conn.commit((errCommit) => {
          if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
          conn.release();
          res.json({ message: "Estoque reabastecido com sucesso!" });
        });
      });
    });
  });
});

// -------------------------------------------------------------------------
// ROTAS DE EXPORTAÇÃO EXCEL (.XLSX)
// -------------------------------------------------------------------------

// 1. EXPORTAR CHAMADOS GERAIS
app.get('/api/relatorios/exportar/chamados', permitirApenas(['admin', 'coordenador']), async (req, res) => {
    try {
        const query = `
            SELECT 
                c.id,
                c.data_abertura,
                c.data_conclusao,
                c.titulo,
                c.status,
                c.prioridade,
                c.categoria,
                c.tipo_manutencao,
                s.nome AS setor_nome,
                e.nome AS equipamento_nome,
                e.patrimonio AS equipamento_patrimonio,
                u.nome AS solicitante_nome,
                c.tecnico_responsavel,
                c.custo_servico
            FROM chamados c
            LEFT JOIN setores s ON c.setor_id = s.id
            LEFT JOIN equipamentos e ON c.equipamento_id = e.id
            LEFT JOIN usuarios u ON COALESCE(c.usuario_abertura_id, c.usuario_id) = u.id
            ORDER BY c.data_abertura DESC
        `;

        db.query(query, async (err, results) => {
            if (err) return res.status(500).json({ error: err.message });

            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Chamados');

            worksheet.columns = [
                { header: 'Nº OS', key: 'id', width: 10 },
                { header: 'Data Abertura', key: 'data_abertura', width: 20 },
                { header: 'Data Conclusão', key: 'data_conclusao', width: 20 },
                { header: 'Status', key: 'status', width: 16 },
                { header: 'Prioridade', key: 'prioridade', width: 14 },
                { header: 'Setor', key: 'setor_nome', width: 24 },
                { header: 'Equipamento', key: 'equipamento_nome', width: 28 },
                { header: 'Patrimônio', key: 'equipamento_patrimonio', width: 15 },
                { header: 'Assunto / Título', key: 'titulo', width: 35 },
                { header: 'Solicitante', key: 'solicitante_nome', width: 24 },
                { header: 'Técnico Responsável', key: 'tecnico_responsavel', width: 24 },
                { header: 'Custo (R$)', key: 'custo_servico', width: 15 }
            ];

            worksheet.getRow(1).eachCell((cell) => {
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
            });

            results.forEach(row => {
                worksheet.addRow({
                    id: row.id,
                    data_abertura: row.data_abertura ? new Date(row.data_abertura).toLocaleString('pt-BR') : '',
                    data_conclusao: row.data_conclusao ? new Date(row.data_conclusao).toLocaleString('pt-BR') : '',
                    status: row.status,
                    prioridade: row.prioridade,
                    setor_nome: row.setor_nome || 'Geral',
                    equipamento_nome: row.equipamento_nome || 'Nenhum',
                    equipamento_patrimonio: row.equipamento_patrimonio || 'S/P',
                    titulo: row.titulo,
                    solicitante_nome: row.solicitante_nome || 'Não informado',
                    tecnico_responsavel: row.tecnico_responsavel || 'Aguardando',
                    custo_servico: Number(row.custo_servico || 0).toFixed(2)
                });
            });

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', 'attachment; filename=relatorio_chamados.xlsx');

            await workbook.xlsx.write(res);
            res.end();
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// 2. EXPORTAR INVENTÁRIO PATRIMONIAL GERAL COM FILTROS DINÂMICOS
app.get('/api/relatorios/exportar/inventario-geral', permitirApenas(['admin', 'coordenador']), async (req, res) => {
    try {
        const { data_inicio, data_fim, setor_id, status, tipo_id, tipo_equipamento_id } = req.query;

        const inicio = data_inicio ? `${data_inicio} 00:00:00` : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0] + ' 00:00:00';
        const fim = data_fim ? `${data_fim} 23:59:59` : new Date().toISOString().split('T')[0] + ' 23:59:59';

        let queryParams = [inicio, fim, inicio, fim];
        let filtrosAdicionais = [];

        if (setor_id && setor_id !== 'todos') {
            filtrosAdicionais.push('e.setor_id = ?');
            queryParams.push(Number(setor_id));
        }

        if (status && status !== 'todos') {
            filtrosAdicionais.push('e.status = ?');
            queryParams.push(status);
        }

        const tipoFiltro = tipo_id || tipo_equipamento_id;
        if (tipoFiltro && tipoFiltro !== 'todos') {
            filtrosAdicionais.push('(e.tipo_id = ? OR e.tipo_equipamento_id = ?)');
            queryParams.push(Number(tipoFiltro), Number(tipoFiltro));
        }

        const clausulaWhere = filtrosAdicionais.length > 0 
            ? `WHERE ${filtrosAdicionais.join(' AND ')}` 
            : '';

        const query = `
            SELECT
                e.id, 
                e.patrimonio,
                e.nome, 
                e.fabricante as marca,
                e.modelo, 
                IFNULL(s.nome, 'Sem Setor') as setor_nome,
                IFNULL(t.nome, 'Sem Tipo') as tipo_nome,
                e.status,
                (
                    SELECT IFNULL(SUM(c.custo_servico), 0) 
                    FROM chamados c 
                    WHERE c.equipamento_id = e.id AND c.data_abertura BETWEEN ? AND ?
                ) +
                (
                    SELECT IFNULL(SUM(ci.quantidade * ci.valor_unitario_na_epoca), 0)
                    FROM chamados_itens ci
                    JOIN chamados ch ON ci.chamado_id = ch.id
                    WHERE ch.equipamento_id = e.id AND ch.data_abertura BETWEEN ? AND ?
                ) + IFNULL(e.valor, 0) as total_gasto
            FROM equipamentos e
            LEFT JOIN setores s ON e.setor_id = s.id
            LEFT JOIN tipos_equipamentos t ON e.tipo_id = t.id
            ` + clausulaWhere + `
            ORDER BY total_gasto DESC, s.nome ASC, e.nome ASC
        `;

        db.query(query, queryParams, async (err, results) => {
            if (err) return res.status(500).json({ error: err.message });

            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Inventário Patrimonial');

            worksheet.columns = [
                { header: 'Patrimônio', key: 'patrimonio', width: 16 },
                { header: 'Equipamento', key: 'nome', width: 32 },
                { header: 'Marca / Fabricante', key: 'marca', width: 22 },
                { header: 'Modelo', key: 'modelo', width: 20 },
                { header: 'Tipo', key: 'tipo_nome', width: 20 },
                { header: 'Setor / Localização', key: 'setor_nome', width: 25 },
                { header: 'Status Atual', key: 'status', width: 16 },
                { header: 'Custo Acumulado (R$)', key: 'total_gasto', width: 22 }
            ];

            worksheet.getRow(1).eachCell((cell) => {
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
            });

            results.forEach(row => {
                worksheet.addRow({
                    patrimonio: row.patrimonio || '---',
                    nome: row.nome,
                    marca: row.marca || 'S/M',
                    modelo: row.modelo || 'S/M',
                    tipo_nome: row.tipo_nome || 'Sem Tipo',
                    setor_nome: row.setor_nome || 'Não definido',
                    status: row.status || 'Ativo',
                    total_gasto: Number(row.total_gasto || 0).toFixed(2)
                });
            });

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', `attachment; filename=inventario_geral_${data_inicio || 'inicio'}_a_${data_fim || 'fim'}.xlsx`);

            await workbook.xlsx.write(res);
            res.end();
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// 3. EXPORTAR RELATÓRIO DE CHAMADOS POR SETOR
app.get('/api/relatorios/exportar/chamados-setor', permitirApenas(['admin', 'coordenador']), async (req, res) => {
    try {
        const { data_inicio, data_fim, setor_id } = req.query;

        const inicio = data_inicio || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        const fim = data_fim || new Date().toISOString().split('T')[0];

        let queryParams = [inicio, fim];
        let filterSetor = '';

        if (setor_id && setor_id !== 'todos') {
            filterSetor = 'AND s.id = ?';
            queryParams.push(Number(setor_id));
        }

        const sql = `
            WITH RECURSIVE ArvoreSetores AS (
                SELECT id, setor_pai_id, nome, CAST(nome AS CHAR(1000)) as caminho
                FROM setores
                WHERE setor_pai_id IS NULL OR setor_pai_id = 0
                
                UNION ALL
                
                SELECT filho.id, filho.setor_pai_id, filho.nome, CONCAT(pai.caminho, ' > ', filho.nome)
                FROM setores filho
                INNER JOIN ArvoreSetores pai ON filho.setor_pai_id = pai.id
            )
            SELECT 
                s.id AS setor_id,
                s.caminho AS nome_setor,
                COUNT(c.id) AS total_chamados
            FROM ArvoreSetores s
            LEFT JOIN chamados c ON c.setor_id = s.id AND DATE(c.data_abertura) BETWEEN ? AND ?
            WHERE 1=1 ${filterSetor}
            GROUP BY s.id, s.caminho
            HAVING total_chamados > 0
            ORDER BY total_chamados DESC, s.caminho ASC
        `;

        db.query(sql, queryParams, async (err, results) => {
            if (err) return res.status(500).json({ error: err.message });

            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Chamados por Setor');

            worksheet.columns = [
                { header: 'Setor', key: 'nome_setor', width: 35 },
                { header: 'Total de Chamados', key: 'total_chamados', width: 20 }
            ];

            worksheet.getRow(1).eachCell((cell) => {
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
            });

            results.forEach(row => {
                worksheet.addRow({
                    nome_setor: row.nome_setor,
                    total_chamados: Number(row.total_chamados || 0)
                });
            });

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', `attachment; filename=chamados_por_setor_${inicio}_a_${fim}.xlsx`);

            await workbook.xlsx.write(res);
            res.end();
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// 4. EXPORTAR ESTOQUE DE INSUMOS
app.get('/api/relatorios/exportar/estoque', permitirApenas(['admin', 'coordenador']), async (req, res) => {
    try {
        const query = `
            SELECT 
                ie.id,
                ie.referencia,
                ie.nome,
                ie.quantidade,
                ie.estoque_minimo,
                ie.valor_unitario,
                (ie.quantidade * ie.valor_unitario) AS valor_total_estoque,
                le.nome AS local_estoque_nome
            FROM itens_estoque ie
            LEFT JOIN locais_estoque le ON ie.local_estoque_id = le.id
            ORDER BY ie.nome ASC
        `;

        db.query(query, async (err, results) => {
            if (err) return res.status(500).json({ error: err.message });

            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Estoque de Insumos');

            worksheet.columns = [
                { header: 'ID', key: 'id', width: 8 },
                { header: 'Referência', key: 'referencia', width: 16 },
                { header: 'Nome da Peça / Insumo', key: 'nome', width: 35 },
                { header: 'Local de Estoque', key: 'local_estoque_nome', width: 22 },
                { header: 'Saldo Atual', key: 'quantidade', width: 14 },
                { header: 'Qtd Mínima', key: 'estoque_minimo', width: 14 },
                { header: 'Valor Unit. (R$)', key: 'valor_unitario', width: 16 },
                { header: 'Valor Total (R$)', key: 'valor_total_estoque', width: 18 }
            ];

            worksheet.getRow(1).eachCell((cell) => {
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } };
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
            });

            results.forEach(row => {
                worksheet.addRow({
                    id: row.id,
                    referencia: row.referencia || '---',
                    nome: row.nome,
                    local_estoque_nome: row.local_estoque_nome || 'Geral',
                    quantidade: row.quantidade,
                    estoque_minimo: row.estoque_minimo || 0,
                    valor_unitario: Number(row.valor_unitario || 0).toFixed(2),
                    valor_total_estoque: Number(row.valor_total_estoque || 0).toFixed(2)
                });
            });

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', 'attachment; filename=estoque_insumos.xlsx');

            await workbook.xlsx.write(res);
            res.end();
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// EXPORTAR RELATÓRIO DE TROCAS DE FILTROS DE ÁGUA (.XLSX)
app.get('/api/relatorios/exportar/filtros', permitirApenas(['admin', 'coordenador']), async (req, res) => {
    try {
        const { data_inicio, data_fim } = req.query;
        const inicio = data_inicio ? `${data_inicio} 00:00:00` : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0] + ' 00:00:00';
        const fim = data_fim ? `${data_fim} 23:59:59` : new Date().toISOString().split('T')[0] + ' 23:59:59';

        const query = `
            SELECT h.id, h.data_troca, h.tecnico_nome, h.obs_intervencao, f.nome AS filtro_nome, s.nome AS setor_nome
            FROM filtros_historico h
            JOIN filtros_agua f ON h.filtro_id = f.id
            LEFT JOIN setores s ON f.setor_id = s.id
            WHERE h.data_troca BETWEEN ? AND ?
            ORDER BY h.data_troca DESC
        `;

        db.query(query, [inicio, fim], async (err, results) => {
            if (err) return res.status(500).json({ error: err.message });

            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Trocas de Filtros');

            worksheet.columns = [
                { header: 'Data da Troca', key: 'data_troca', width: 18 },
                { header: 'Ponto / Local', key: 'filtro_nome', width: 30 },
                { header: 'Setor', key: 'setor_nome', width: 25 },
                { header: 'Insumo Utilizado', key: 'insumo', width: 30 },
                { header: 'Responsável Técnico', key: 'tecnico_nome', width: 25 },
                { header: 'Laudo / Observações', key: 'observacao', width: 45 },
                { header: 'Custo Médio (R$)', key: 'custo', width: 18 }
            ];

            // Cabeçalho estilizado em azul ardósia escuro
            worksheet.getRow(1).eachCell((cell) => {
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0284C7' } };
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
            });

            results.forEach(row => {
                let insumo = 'Nenhum insumo baixado';
                let obsLimpa = row.obs_intervencao || '';
                let custo = '0.00';

                if (row.obs_intervencao && row.obs_intervencao.includes('Peça Deduzida:')) {
                    try {
                        const trecho = row.obs_intervencao.split('Peça Deduzida:')[1];
                        insumo = trecho.split('|')[0].replace(']', '').trim();
                    } catch {}
                }

                if (row.obs_intervencao && row.obs_intervencao.includes('[')) {
                    obsLimpa = row.obs_intervencao.split('[')[0].trim();
                }

                if (row.obs_intervencao && row.obs_intervencao.includes('Custo Médio: R$')) {
                    try {
                        const partes = row.obs_intervencao.split('Custo Médio: R$');
                        if (partes[1]) {
                            custo = parseFloat(partes[1].replace(']', '').trim()).toFixed(2);
                        }
                    } catch {}
                }

                worksheet.addRow({
                    data_troca: row.data_troca ? new Date(row.data_troca).toLocaleDateString('pt-BR') : '',
                    filtro_nome: row.filtro_nome,
                    setor_nome: row.setor_nome || 'Não Informado',
                    insumo: insumo,
                    tecnico_nome: row.tecnico_nome,
                    observacao: obsLimpa,
                    custo: custo
                });
            });

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', `attachment; filename=relatorio_filtros_${data_inicio}_a_${data_fim}.xlsx`);

            await workbook.xlsx.write(res);
            res.end();
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// EXPORTAR RELATÓRIO CONSOLIDADO DE ESTOQUE POR LOCAL (.XLSX)
app.get('/api/relatorios/exportar/estoque-local', permitirApenas(['admin', 'coordenador']), async (req, res) => {
    try {
        const { local_estoque_id, data_inicio, data_fim, tipo_registro } = req.query;

        let query = `
            SELECT * FROM (
                SELECT 
                    i.id, 
                    i.nome, 
                    IFNULL(i.referencia, '---') AS referencia, 
                    i.quantidade, 
                    i.valor_unitario, 
                    IFNULL(i.data_cadastro, NOW()) AS data_cadastro,
                    'Insumo' AS tipo_registro, 
                    i.local_estoque_id, 
                    l.nome AS nome_estoque, 
                    IFNULL(i.descricao, 'Sem descrição informada') AS descricao
                FROM itens_estoque i
                JOIN locais_estoque l ON i.local_estoque_id = l.id
                
                UNION ALL
                
                SELECT 
                    e.id, 
                    CONCAT(e.nome, ' (S/N: ', IFNULL(e.num_serie, 'N/A'), ')') AS nome,
                    IFNULL(e.patrimonio, 'S/Patrimônio') AS referencia, 
                    1 AS quantidade, 
                    0.00 AS valor_unitario, 
                    IFNULL(e.data_ultima_preventiva, CURDATE()) AS data_cadastro,
                    'Equipamento' AS tipo_registro, 
                    e.local_estoque_id, 
                    l.nome AS nome_estoque, 
                    CONCAT('Modelo: ', IFNULL(e.modelo, 'Não informado'), ' | Fabricante: ', IFNULL(e.fabricante, 'Não informado')) AS descricao
                FROM equipamentos e
                JOIN locais_estoque l ON e.local_estoque_id = l.id
            ) AS tabela_consolidada
            WHERE 1=1
        `;
        const queryParams = [];

        if (local_estoque_id && local_estoque_id !== 'todos') {
            query += ` AND local_estoque_id = ?`;
            queryParams.push(Number(local_estoque_id));
        }

        if (tipo_registro && tipo_registro !== 'todos') {
            query += ` AND tipo_registro = ?`;
            queryParams.push(tipo_registro);
        }

        if (data_inicio && data_fim) {
            query += ` AND data_cadastro BETWEEN ? AND ?`;
            queryParams.push(`${data_inicio} 00:00:00`, `${data_fim} 23:59:59`);
        }

        query += ` ORDER BY nome_estoque ASC, tipo_registro DESC, nome ASC`;

        db.query(query, queryParams, async (err, results) => {
            if (err) return res.status(500).json({ error: err.message });

            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Balanço de Estoque');

            worksheet.columns = [
                { header: 'Descrição / Especificação', key: 'nome', width: 35 },
                { header: 'Tipo', key: 'tipo_registro', width: 16 },
                { header: 'Origem / Estoque', key: 'nome_estoque', width: 25 },
                { header: 'Ref / Patrimônio', key: 'referencia', width: 20 },
                { header: 'Qtd', key: 'quantidade', width: 12 },
                { header: 'Preço Unit. (R$)', key: 'valor_unitario', width: 18 },
                { header: 'Subtotal (R$)', key: 'subtotal', width: 18 },
                { header: 'Detalhes / Observações', key: 'descricao', width: 40 }
            ];

            worksheet.getRow(1).eachCell((cell) => {
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
            });

            results.forEach(row => {
                const subtotal = Number(row.quantidade || 0) * Number(row.valor_unitario || 0);
                worksheet.addRow({
                    nome: row.nome,
                    tipo_registro: row.tipo_registro,
                    nome_estoque: row.nome_estoque,
                    referencia: row.referencia,
                    quantidade: Number(row.quantidade || 0),
                    valor_unitario: Number(row.valor_unitario || 0).toFixed(2),
                    subtotal: subtotal.toFixed(2),
                    descricao: row.descricao
                });
            });

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', `attachment; filename=balanco_estoque_local_${data_inicio || 'inicio'}_a_${data_fim || 'fim'}.xlsx`);

            await workbook.xlsx.write(res);
            res.end();
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// EXPORTAR RELATÓRIO DE CUSTOS POR SETOR (.XLSX)
app.get('/api/relatorios/exportar/custos-setor', permitirApenas(['admin', 'coordenador']), async (req, res) => {
    try {
        const { data_inicio, data_fim, setor_id } = req.query;

        const inicio = data_inicio || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0] + ' 00:00:00';
        const fim = data_fim || new Date().toISOString().split('T')[0] + ' 23:59:59';

        let queryParams = [inicio, fim];
        let filterSetor = '';

        if (setor_id && setor_id !== 'todos') {
            filterSetor = 'AND s.id = ?';
            queryParams.push(setor_id);
        }

        const sql = `
            WITH RECURSIVE ArvoreSetores AS (
                SELECT id, setor_pai_id, nome, CAST(nome AS CHAR(1000)) as caminho
                FROM setores
                WHERE setor_pai_id IS NULL OR setor_pai_id = 0
                
                UNION ALL
                
                SELECT filho.id, filho.setor_pai_id, filho.nome, CONCAT(pai.caminho, ' > ', filho.nome)
                FROM setores filho
                INNER JOIN ArvoreSetores pai ON filho.setor_pai_id = pai.id
            )
            SELECT 
                s.id AS setor_id,
                s.caminho AS nome_setor,
                COUNT(c.id) AS total_chamados,
                SUM(COALESCE(c.custo_servico, 0)) AS total_custo_servico,
                SUM(COALESCE(ci.total_pecas, 0)) AS total_custo_pecas,
                (SUM(COALESCE(c.custo_servico, 0)) + SUM(COALESCE(ci.total_pecas, 0))) AS custo_total_geral
            FROM ArvoreSetores s
            LEFT JOIN chamados c ON c.setor_id = s.id AND c.data_abertura BETWEEN ? AND ?
            LEFT JOIN (
                SELECT chamado_id, SUM(quantidade * valor_unitario_na_epoca) AS total_pecas
                FROM chamados_itens
                GROUP BY chamado_id
            ) ci ON ci.chamado_id = c.id
            WHERE 1=1 ${filterSetor}
            GROUP BY s.id, s.caminho
            ORDER BY custo_total_geral DESC, s.caminho ASC
        `;

        db.query(sql, queryParams, async (err, results) => {
            if (err) return res.status(500).json({ error: err.message });

            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Custos por Setor');

            worksheet.columns = [
                { header: 'Setor Hospitalar', key: 'nome_setor', width: 35 },
                { header: 'Nº Chamados (OS)', key: 'total_chamados', width: 18 },
                { header: 'Custos de Serviços (R$)', key: 'total_custo_servico', width: 22 },
                { header: 'Custos de Peças (R$)', key: 'total_custo_pecas', width: 20 },
                { header: 'Total Acumulado (R$)', key: 'custo_total_geral', width: 22 }
            ];

            // Cabeçalho estilizado em azul escuro
            worksheet.getRow(1).eachCell((cell) => {
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
            });

            results.forEach(row => {
                worksheet.addRow({
                    nome_setor: row.nome_setor,
                    total_chamados: Number(row.total_chamados || 0),
                    total_custo_servico: Number(row.total_custo_servico || 0).toFixed(2),
                    total_custo_pecas: Number(row.total_custo_pecas || 0).toFixed(2),
                    custo_total_geral: Number(row.custo_total_geral || 0).toFixed(2)
                });
            });

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', `attachment; filename=custos_por_setor_${data_inicio || 'inicio'}_a_${data_fim || 'fim'}.xlsx`);

            await workbook.xlsx.write(res);
            res.end();
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// =========================================================================
// MÓDULO: MANUTENÇÃO PLANEJADA (PREVENTIVAS / CORRETIVAS PROGRAMADAS)
// =========================================================================

// 1. Listar todas as manutenções planejadas
app.get('/api/manutencoes-planejadas', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const query = `
        SELECT 
            mp.*,
            -- Se a OS vinculada estiver concluída, exibe como 'Concluído'
            CASE 
                WHEN c.status = 'Concluído' THEN 'Concluído'
                ELSE mp.status 
            END AS status,
            e.nome AS equipamento_nome,
            e.patrimonio AS equipamento_patrimonio,
            s.nome AS setor_nome,
            u.nome AS tecnico_nome,
            f.nome_fantasia AS fornecedor_nome
        FROM manutencoes_planejadas mp
        LEFT JOIN chamados c ON c.id = mp.chamado_execucao_id
        LEFT JOIN equipamentos e ON e.id = mp.equipamento_id
        LEFT JOIN setores s ON s.id = mp.setor_id
        LEFT JOIN usuarios u ON u.id = mp.tecnico_id
        LEFT JOIN fornecedores f ON f.id = mp.fornecedor_id
        ORDER BY mp.data_programada ASC, mp.hora_programada ASC
    `;

    db.query(query, (err, results) => {
        if (err) {
            console.error("❌ Erro ao listar manutenções planejadas:", err.message);
            return res.status(500).json({ error: err.message });
        }
        res.json(results || []);
    });
});

// 2. Alertas do dia (Hoje ou Atrasadas pendentes de execução)
app.get('/api/manutencoes-planejadas/alertas-hoje', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const query = `
        SELECT 
            mp.*,
            e.nome AS equipamento_nome,
            e.patrimonio AS equipamento_patrimonio,
            s.nome AS setor_nome,
            u.nome AS tecnico_nome,
            f.nome_fantasia AS fornecedor_nome
        FROM manutencoes_planejadas mp
        LEFT JOIN equipamentos e ON e.id = mp.equipamento_id
        LEFT JOIN setores s ON s.id = mp.setor_id
        LEFT JOIN usuarios u ON u.id = mp.tecnico_id
        LEFT JOIN fornecedores f ON f.id = mp.fornecedor_id
        WHERE mp.status = 'Agendado'
          AND mp.data_programada <= CURDATE()
        ORDER BY mp.data_programada ASC, mp.hora_programada ASC
    `;

    db.query(query, (err, results) => {
        if (err) {
            console.error("❌ Erro ao buscar alertas de manutenções planejadas:", err.message);
            return res.status(500).json({ error: err.message });
        }
        res.json(results || []);
    });
});

// 3. Cadastrar novo planejamento
app.post('/api/manutencoes-planejadas', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const {
        titulo,
        descricao_planejamento,
        tipo,
        equipamento_id,
        setor_id,
        chamado_origem_id,
        data_programada,
        hora_programada,
        motivo_janela,
        prioridade,
        tipo_responsavel,
        tecnico_id,
        fornecedor_id,
        criado_por_nome
    } = req.body;

    if (!titulo || !descricao_planejamento || !data_programada) {
        return res.status(400).json({ error: "Título, detalhamento e data programada são obrigatórios." });
    }

    const v_equip = equipamento_id && equipamento_id !== "" && equipamento_id !== "null" ? Number(equipamento_id) : null;
    const v_setor = setor_id && setor_id !== "" && setor_id !== "null" ? Number(setor_id) : null;
    const v_chamado_origem = chamado_origem_id && chamado_origem_id !== "" && chamado_origem_id !== "null" ? Number(chamado_origem_id) : null;    const v_tecnico = tecnico_id && tecnico_id !== "" && tecnico_id !== "null" ? Number(tecnico_id) : null;
    const v_fornecedor = fornecedor_id && fornecedor_id !== "" && fornecedor_id !== "null" ? Number(fornecedor_id) : null;

    const query = `
        INSERT INTO manutencoes_planejadas (
            titulo, descricao_planejamento, tipo, equipamento_id, setor_id,
            chamado_origem_id, data_programada, hora_programada, motivo_janela,
            prioridade, tipo_responsavel, tecnico_id, fornecedor_id, criado_por_nome, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Agendado')
    `;

    const values = [
        titulo.trim(),
        descricao_planejamento,
        tipo || 'Corretiva Programada',
        v_equip,
        v_setor,
        v_chamado_origem,
        data_programada,
        hora_programada || null,
        motivo_janela || null,
        prioridade || 'Média',
        tipo_responsavel || 'Interno',
        v_tecnico,
        v_fornecedor,
        criado_por_nome || 'Sistema'
    ];

    db.query(query, values, (err, result) => {
        if (err) {
            console.error("❌ Erro ao cadastrar manutenção planejada:", err.message);
            return res.status(500).json({ error: err.message });
        }
        res.status(201).json({ message: "Manutenção planejada cadastrada com sucesso! 📅✅", id: result.insertId });
    });
});

// 4. Iniciar Execução (Converte Planejamento em OS / Chamado ativo)
app.post('/api/manutencoes-planejadas/:id/gerar-os', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { id } = req.params;
    const { usuario_id } = req.body;

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        conn.query("SELECT * FROM manutencoes_planejadas WHERE id = ?", [id], (errPlano, resPlano) => {
            if (errPlano || resPlano.length === 0) {
                return conn.rollback(() => {
                    conn.release();
                    res.status(404).json({ error: "Planejamento não encontrado." });
                });
            }

            const plano = resPlano[0];
            const descProblema = `[MANUTENÇÃO PLANEJADA #${plano.id}]\n${plano.descricao_planejamento}\n\nJanela / Motivo Operacional: ${plano.motivo_janela || 'Nenhum'}`;
            const tipoChamado = plano.tipo === 'Preventiva' ? 'Preventiva' : 'Corretiva';

            const sqlInsertOS = `
                INSERT INTO chamados (
                    setor_id, equipamento_id, titulo, descricao_problema,
                    prioridade, categoria, status, data_abertura, usuario_abertura_id,
                    tipo_manutencao, tipo_atendimento, tecnico_id, fornecedor_id
                ) VALUES (?, ?, ?, ?, ?, 'Manutenção', 'Em Atendimento', NOW(), ?, ?, ?, ?, ?)
            `;

            const valuesOS = [
                plano.setor_id,
                plano.equipamento_id,
                `[Planejada] ${plano.titulo}`,
                descProblema,
                plano.prioridade || 'Média',
                Number(usuario_id || 1),
                tipoChamado,
                plano.tipo_responsavel || 'Interno',
                plano.tecnico_id,
                plano.fornecedor_id
            ];

            conn.query(sqlInsertOS, valuesOS, (errOS, resOS) => {
                if (errOS) {
                    return conn.rollback(() => {
                        conn.release();
                        console.error("❌ Erro ao criar chamado da planejada:", errOS.message);
                        res.status(500).json({ error: errOS.message });
                    });
                }

                const novoChamadoId = resOS.insertId;

                const sqlUpdatePlano = `
                    UPDATE manutencoes_planejadas 
                    SET status = 'Em Andamento', chamado_execucao_id = ? 
                    WHERE id = ?
                `;

                conn.query(sqlUpdatePlano, [novoChamadoId, id], (errUp) => {
                    if (errUp) {
                        return conn.rollback(() => {
                            conn.release();
                            res.status(500).json({ error: errUp.message });
                        });
                    }

                    conn.commit((errCommit) => {
                        if (errCommit) {
                            return conn.rollback(() => {
                                conn.release();
                                res.status(500).json({ error: errCommit.message });
                            });
                        }
                        conn.release();
                        res.json({ message: "Ordem de Serviço gerada com sucesso!", chamado_id: novoChamadoId });
                    });
                });
            });
        });
    });
});

// 5. Cancelar ou Concluir Planejamento diretamente
app.patch('/api/manutencoes-planejadas/:id/status', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { id } = req.params;
    const { status } = req.body;

    const statusValidos = ['Agendado', 'Em Andamento', 'Concluído', 'Cancelado'];
    if (!statusValidos.includes(status)) {
        return res.status(400).json({ error: "Status inválido." });
    }

    const query = `UPDATE manutencoes_planejadas SET status = ? WHERE id = ?`;
    db.query(query, [status, id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: `Planejamento alterado para ${status} com sucesso!` });
    });
});

// EDITAR DADOS PRINCIPAIS DO CHAMADO (SETOR, ATIVO, ASSUNTO, PRIORIDADE)
app.put('/api/chamados/:id/editar-dados', permitirApenas(['admin', 'coordenador']), upload.single('foto'), (req, res) => {
    const { id } = req.params;
    const { setor_id, equipamento_id, titulo, descricao_problema, prioridade, categoria, usuario_nome } = req.body;

    if (!setor_id || !titulo || !descricao_problema) {
        return res.status(400).json({ error: "Setor, Título e Descrição são campos obrigatórios." });
    }

    const foto_abertura = req.file ? `/uploads/${req.file.filename}` : null;
    const v_setor = Number(setor_id);
    const v_equip = equipamento_id && equipamento_id !== "null" && equipamento_id !== "" ? Number(equipamento_id) : null;

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        const queryUpdate = `
            UPDATE chamados 
            SET setor_id = ?, 
                equipamento_id = ?, 
                titulo = ?, 
                descricao_problema = ?, 
                prioridade = ?, 
                categoria = ?,
                foto_abertura = COALESCE(?, foto_abertura)
            WHERE id = ?
        `;

        conn.query(queryUpdate, [v_setor, v_equip, titulo.trim(), descricao_problema, prioridade || 'Média', categoria || 'Manutenção', foto_abertura, id], (errUp) => {
            if (errUp) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });

            const msgHist = `[✏️ DADOS DA OS EDITADOS] Setor ID: ${v_setor} | Equipamento ID: ${v_equip || 'Nenhum'} | Prioridade: ${prioridade || 'Média'}${foto_abertura ? ' | Foto de abertura atualizada' : ''}`;
            const queryHist = `
                INSERT INTO chamados_historico (chamado_id, tecnico_nome, texto_historico, status_momento, data_registro) 
                VALUES (?, ?, ?, 'Em Atendimento', NOW())
            `;

            conn.query(queryHist, [id, usuario_nome || 'Gestor', msgHist], (errHist) => {
                if (errHist) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHist.message }); });

                conn.commit((errCommit) => {
                    if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                    conn.release();
                    res.json({ message: "Dados do chamado atualizados com sucesso!", foto_abertura });
                });
            });
        });
    });
});

// 🚚 1. ENVIAR PARA MANUTENÇÃO EXTERNA A PARTIR DA OS
app.post('/api/chamados/:id/saida-externa', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { id } = req.params;
    const { fornecedor_id, tecnico_nome, descricao_motivo, data_previsao_retorno } = req.body;

    if (!fornecedor_id || !descricao_motivo) {
        return res.status(400).json({ error: "Fornecedor e motivo da saída são obrigatórios." });
    }

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        // Busca o equipamento atrelado ao chamado
        conn.query("SELECT id, equipamento_id FROM chamados WHERE id = ?", [id], (errCh, resCh) => {
            if (errCh || resCh.length === 0) {
                return conn.rollback(() => { conn.release(); res.status(404).json({ error: "Chamado não encontrado." }); });
            }

            const equipamentoId = resCh[0].equipamento_id;

            // 1. Atualiza a OS para 'Aguardando Externa'
            const qUpChamado = `
                UPDATE chamados 
                SET status = 'Aguardando Externa',
                    em_manutencao_externa = 1,
                    fornecedor_externo_id = ?,
                    data_saida_externa = NOW(),
                    data_previsao_retorno_externa = ?,
                    motivo_saida_externa = ?
                WHERE id = ?
            `;

            conn.query(qUpChamado, [Number(fornecedor_id), data_previsao_retorno || null, descricao_motivo, id], (errUpCh) => {
                if (errUpCh) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUpCh.message }); });

                // 2. Se houver equipamento atrelado, atualiza status para 'Em Manutenção'
                const updateEquip = equipamentoId ? 
                    new Promise((resolve, reject) => {
                        conn.query("UPDATE equipamentos SET status = 'Em Manutenção' WHERE id = ?", [equipamentoId], (errEq) => {
                            if (errEq) return reject(errEq);
                            resolve();
                        });
                    }) : Promise.resolve();

                updateEquip.then(() => {
                    // 3. Registra log na linha do tempo do chamado
                    const textoLog = `[🚚 ENVIADO PARA MANUTENÇÃO EXTERNA] Fornecedor ID: ${fornecedor_id}. Motivo: ${descricao_motivo}`;
                    const qHist = `
                        INSERT INTO chamados_historico (chamado_id, tecnico_nome, texto_historico, status_momento, data_registro)
                        VALUES (?, ?, ?, 'Aguardando Externa', NOW())
                    `;

                    conn.query(qHist, [id, tecnico_nome || 'Técnico', textoLog], (errHist) => {
                        if (errHist) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHist.message }); });

                        conn.commit((errCommit) => {
                            if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                            conn.release();
                            res.json({ message: "Equipamento enviado para assistência externa via OS com sucesso!" });
                        });
                    });
                }).catch(errEqCatch => {
                    conn.rollback(() => { conn.release(); res.status(500).json({ error: errEqCatch.message }); });
                });
            });
        });
    });
});

// 🛬 2. REGISTRAR RETORNO DA MANUTENÇÃO EXTERNA NA OS
app.post('/api/chamados/:id/retorno-externo', permitirApenas(['admin', 'coordenador', 'tecnico']), uploadDocumento.single('laudo_tecnico'), (req, res) => {
    const { id } = req.params;
    const { numero_nf, valor_servico, observacao, tecnico_nome, setor_destino_reserva_id } = req.body;
    const url_laudo = req.file ? `/uploads/${req.file.filename}` : null;

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        conn.query("SELECT id, equipamento_id, setor_id FROM chamados WHERE id = ?", [id], (errCh, resCh) => {
            if (errCh || resCh.length === 0) {
                return conn.rollback(() => { conn.release(); res.status(404).json({ error: "Chamado não encontrado." }); });
            }

            const equipamentoId = resCh[0].equipamento_id;
            const valorTotalServico = Number(valor_servico || 0);
            
            // Se o técnico escolheu um setor de estoque (ex: 129 ou 233), usa ele. 
            // Senão, mantém o que o equipamento já tinha.
            const setorFinalEquip = setor_destino_reserva_id && setor_destino_reserva_id !== "" 
                ? Number(setor_destino_reserva_id) 
                : null;

            // 1. Atualiza dados na OS e altera o status para 'Em Andamento' (ou encerra)
            const qUpChamado = `
                UPDATE chamados 
                SET status = 'Em Andamento',
                    em_manutencao_externa = 0,
                    numero_nf_retorno = ?,
                    valor_servico_externo = ?,
                    laudo_tecnico_externo = IFNULL(?, laudo_tecnico_externo),
                    custo_total = IFNULL(custo_total, 0) + ?
                WHERE id = ?
            `;

            conn.query(qUpChamado, [numero_nf || null, valorTotalServico, url_laudo, valorTotalServico, id], (errUpCh) => {
                if (errUpCh) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUpCh.message }); });

                // 2. Coloca o equipamento em 'Reserva' e move para o setor de estoque escolhido
                const reativarEquip = equipamentoId ? 
                    new Promise((resolve, reject) => {
                        const sqlEquip = setorFinalEquip 
                            ? "UPDATE equipamentos SET status = 'Reserva', setor_id = ? WHERE id = ?"
                            : "UPDATE equipamentos SET status = 'Reserva' WHERE id = ?";
                        const paramsEquip = setorFinalEquip 
                            ? [setorFinalEquip, equipamentoId] 
                            : [equipamentoId];

                        conn.query(sqlEquip, paramsEquip, (errEq) => {
                            if (errEq) return reject(errEq);
                            resolve();
                        });
                    }) : Promise.resolve();

                reativarEquip.then(() => {
                    // 3. Adiciona histórico com o retorno e custo
                    const textoLog = `[🛬 RETORNO DE MANUTENÇÃO EXTERNA] NF: ${numero_nf || 'S/N'} | Custo: R$ ${valorTotalServico.toFixed(2)}. Parecer: ${observacao || 'Equipamento testado e retornado para Reserva.'}`;
                    const qHist = `
                        INSERT INTO chamados_historico (chamado_id, tecnico_nome, texto_historico, status_momento, url_anexo, data_registro)
                        VALUES (?, ?, ?, 'Em Andamento', ?, NOW())
                    `;

                    conn.query(qHist, [id, tecnico_nome || 'Técnico', textoLog, url_laudo], (errHist) => {
                        if (errHist) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errHist.message }); });

                        conn.commit((errCommit) => {
                            if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                            conn.release();
                            res.json({ message: "Retorno externo registrado e equipamento guardado em Reserva!" });
                        });
                    });
                }).catch(errEqCatch => {
                    conn.rollback(() => { conn.release(); res.status(500).json({ error: errEqCatch.message }); });
                });
            });
        });
    });
});

app.get('/api/categorias-chamado', (req, res) => {
    db.query('SELECT * FROM categorias_chamado WHERE ativo = 1 ORDER BY nome ASC', (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

// =========================================================================
// 📑 MÓDULO: ORÇAMENTOS EXTERNOS (INTEGRADO A FINANCEIRO, NF, OS E PREDIAL)
// =========================================================================

let uploadOrcamento;

(() => {
    try {
        const _fs = require('fs');
        const _path = require('path');
        const _multer = require('multer');

        const pastaUploads = _path.join(__dirname, 'uploads', 'orcamentos');
        if (!_fs.existsSync(pastaUploads)) {
            _fs.mkdirSync(pastaUploads, { recursive: true });
        }

        const storageOrcamento = _multer.diskStorage({
            destination: (req, file, cb) => cb(null, pastaUploads),
            filename: (req, file, cb) => {
                const ext = _path.extname(file.originalname);
                const nomeLimpo = _path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9]/g, '_');
                cb(null, `orc-${Date.now()}-${nomeLimpo}${ext}`);
            }
        });

        uploadOrcamento = _multer({
            storage: storageOrcamento,
            limits: { fileSize: 15 * 1024 * 1024 }
        });
    } catch (err) {
        console.warn("⚠️ Multer não pôde ser carregado para orçamentos. Fallback sem upload ativado.");
        uploadOrcamento = { single: () => (req, res, next) => next() };
    }
})();

// 1. Listar todos os orçamentos (com Meio de Pagamento, NF vinculada, Boletos e JSON de Itens)
app.get('/api/orcamentos-externos', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const query = `
        WITH RECURSIVE ArvoreSetores AS (
            SELECT id, setor_pai_id, nome, CAST(nome AS CHAR(1000)) AS caminho
            FROM setores
            WHERE setor_pai_id IS NULL OR setor_pai_id = 0
            UNION ALL
            SELECT filho.id, filho.setor_pai_id, filho.nome, CONCAT(pai.caminho, ' > ', filho.nome)
            FROM setores filho
            INNER JOIN ArvoreSetores pai ON filho.setor_pai_id = pai.id
        )
        SELECT 
            o.id, o.codigo_orcamento, o.fornecedor_id, o.setor_id, o.data_emissao, 
            o.valor_total, o.forma_pagamento_id, o.parcelas, o.nota_fiscal_id,
            IFNULL(o.nota_fiscal_numero, nf.numero_nf) AS nota_fiscal_numero,
            nf.valor_total AS nf_valor_total,
            nf.url_danfe AS nf_url_danfe,
            nf.status AS nf_status,
            o.status, o.tipo_orcamento, o.observacoes, o.anexo_url, o.created_at,
            o.justificativa_aprovacao, o.data_aprovacao,
            fp.nome AS forma_pagamento_nome,
            fp.tipo AS forma_pagamento_tipo,
            fp.ultimos_digitos AS forma_pagamento_digitos,
            COALESCE(f.nome_fantasia, f.razao_social, 'Prestador Avulso') AS fornecedor_nome,
            COALESCE(s.caminho, 'Geral / Manutenção') AS setor_nome,
            u_aprov.nome AS aprovado_por_nome,
            COUNT(DISTINCT oi.id) AS total_itens,
            COUNT(DISTINCT b.id) AS total_boletos,
            SUM(CASE WHEN b.status_pagamento != 'Pago' AND b.data_vencimento < CURDATE() THEN 1 ELSE 0 END) AS boletos_atrasados,
            SUM(CASE WHEN b.status_pagamento != 'Pago' AND b.data_vencimento BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 5 DAY) THEN 1 ELSE 0 END) AS boletos_vencendo_breve
        FROM orcamentos_externos o
        LEFT JOIN fornecedores f ON o.fornecedor_id = f.id
        LEFT JOIN ArvoreSetores s ON o.setor_id = s.id
        LEFT JOIN formas_pagamento fp ON o.forma_pagamento_id = fp.id
        LEFT JOIN notas_fiscais nf ON o.nota_fiscal_id = nf.id
        LEFT JOIN usuarios u_aprov ON o.aprovado_por_id = u_aprov.id
        LEFT JOIN orcamentos_externos_itens oi ON oi.orcamento_id = o.id
        LEFT JOIN boletos b ON b.nota_fiscal_id = nf.id
        GROUP BY o.id
        ORDER BY o.id DESC
    `;

    db.query(query, (err, rows) => {
        if (err) {
            console.error("❌ Erro ao listar orçamentos externos:", err.message);
            return res.status(500).json({ error: err.message });
        }

        const lista = rows || [];
        if (lista.length === 0) return res.json([]);

        const ids = lista.map(r => r.id);
        db.query(
            `SELECT id, orcamento_id, chamado_id, equipamento_id, item_titulo, descricao_proposta, valor_unitario
             FROM orcamentos_externos_itens WHERE orcamento_id IN (?) ORDER BY id ASC`,
            [ids],
            (errItens, itensRows) => {
                const mapaItens = new Map();
                (itensRows || []).forEach(it => {
                    if (!mapaItens.has(it.orcamento_id)) mapaItens.set(it.orcamento_id, []);
                    mapaItens.get(it.orcamento_id).push(it);
                });

                res.json(lista.map(r => ({ ...r, itens: mapaItens.get(r.id) || [] })));
            }
        );
    });
});

// 2. Buscar chamados disponíveis para orçar (OSs abertas / em atendimento)
app.get('/api/orcamentos-externos/chamados-disponiveis', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const query = `
        WITH RECURSIVE ArvoreSetores AS (
            SELECT id, setor_pai_id, nome, CAST(nome AS CHAR(1000)) AS caminho
            FROM setores
            WHERE setor_pai_id IS NULL OR setor_pai_id = 0
            UNION ALL
            SELECT filho.id, filho.setor_pai_id, filho.nome, CONCAT(pai.caminho, ' > ', filho.nome)
            FROM setores filho
            INNER JOIN ArvoreSetores pai ON filho.setor_pai_id = pai.id
        )
        SELECT c.id, c.titulo, c.equipamento_id, c.fornecedor_id, c.setor_id, c.status, c.em_manutencao_externa,
               e.nome AS equipamento_nome, e.patrimonio, e.num_serie, s.caminho AS setor_nome
        FROM chamados c
        LEFT JOIN equipamentos e ON c.equipamento_id = e.id
        LEFT JOIN ArvoreSetores s ON c.setor_id = s.id
        WHERE c.status NOT IN ('Concluído', 'Cancelado')
        ORDER BY c.id DESC
    `;

    db.query(query, (err, rows) => {
        if (err) {
            console.error("❌ Erro na busca de chamados disponíveis:", err.message);
            return res.status(500).json({ error: err.message });
        }
        res.json(rows || []);
    });
});

// 3. Criar novo orçamento (Misto: OS ou Avulso + Anexo) - Transacional
app.post('/api/orcamentos-externos', permitirApenas(['admin', 'coordenador']), uploadOrcamento.single('anexo'), (req, res) => {
    const { fornecedor_id, setor_id, observacoes } = req.body;
    let itens = [];

    try {
        itens = typeof req.body.itens === 'string' ? JSON.parse(req.body.itens) : (req.body.itens || []);
    } catch {
        return res.status(400).json({ error: 'Formato de itens inválido na requisição.' });
    }

    if (!fornecedor_id || !Array.isArray(itens) || itens.length === 0) {
        return res.status(400).json({ error: 'Fornecedor e ao menos 1 item de serviço são obrigatórios.' });
    }

    const v_fornecedor = Number(fornecedor_id);
    const v_setor = setor_id && setor_id !== "" && setor_id !== "null" ? Number(setor_id) : null;
    const anexoUrl = req.file ? `/uploads/orcamentos/${req.file.filename}` : null;
    const codigo = `ORC-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
    const valorTotal = itens.reduce((acc, it) => acc + (Number(it.valor_unitario) || 0), 0);
    const usuarioId = Number(req.headers['x-usuario-id'] || 1);

    const temOS = itens.some(i => i.chamado_id);
    const temAvulso = itens.some(i => !i.chamado_id);
    const tipoOrcamento = temOS && temAvulso ? 'misto' : (temOS ? 'os' : 'avulso');

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        const queryMestre = `
            INSERT INTO orcamentos_externos 
            (codigo_orcamento, fornecedor_id, setor_id, data_emissao, valor_total, status, tipo_orcamento, observacoes, anexo_url, criado_por_id)
            VALUES (?, ?, ?, CURDATE(), ?, 'Pendente Aprovação', ?, ?, ?, ?)
        `;

        conn.query(queryMestre, [codigo, v_fornecedor, v_setor, valorTotal, tipoOrcamento, observacoes || null, anexoUrl, usuarioId], (errIns, result) => {
            if (errIns) {
                return conn.rollback(() => { conn.release(); res.status(500).json({ error: errIns.message }); });
            }

            const orcamentoId = result.insertId;

            const valuesItens = itens.map(item => [
                orcamentoId,
                item.chamado_id ? Number(item.chamado_id) : null,
                item.item_titulo || (item.chamado_id ? `OS #${item.chamado_id} - ${item.equipamento_nome || ''}` : 'Serviço Predial / Avulso'),
                item.setor_id ? Number(item.setor_id) : v_setor,
                item.equipamento_id ? Number(item.equipamento_id) : null,
                item.descricao_proposta || '',
                Number(item.valor_unitario) || 0
            ]);

            const queryItens = `
                INSERT INTO orcamentos_externos_itens 
                (orcamento_id, chamado_id, item_titulo, setor_id, equipamento_id, descricao_proposta, valor_unitario)
                VALUES ?
            `;

            conn.query(queryItens, [valuesItens], (errItens) => {
                if (errItens) {
                    return conn.rollback(() => { conn.release(); res.status(500).json({ error: errItens.message }); });
                }

                const tarefasOS = itens
                    .filter(item => item.chamado_id)
                    .map(item => new Promise((resolve, reject) => {
                        const valItem = Number(item.valor_unitario) || 0;
                        conn.query(
                            `UPDATE chamados SET custo_servico = ?, fornecedor_id = ? WHERE id = ?`,
                            [valItem, v_fornecedor, Number(item.chamado_id)],
                            (errUpCh) => {
                                if (errUpCh) return reject(errUpCh);
                                conn.query(
                                    `INSERT INTO chamados_historico (chamado_id, tecnico_nome, texto_historico, status_momento, data_registro) VALUES (?, 'Sistema', ?, 'Em Atendimento', NOW())`,
                                    [Number(item.chamado_id), `[📑 ORÇAMENTO GERADO] Vinculado ao Lote ${codigo} no valor de R$ ${valItem.toFixed(2)}.`],
                                    (errHist) => (errHist ? reject(errHist) : resolve())
                                );
                            }
                        );
                    }));

                Promise.all(tarefasOS)
                    .then(() => {
                        conn.commit((errCommit) => {
                            if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                            conn.release();
                            res.status(201).json({ success: true, orcamentoId, codigo, message: `Orçamento ${codigo} criado com sucesso!` });
                        });
                    })
                    .catch((errTask) => {
                        conn.rollback(() => { conn.release(); res.status(500).json({ error: errTask.message }); });
                    });
            });
        });
    });
});

// 4. Detalhes completos para espelho e impressão A4
app.get('/api/orcamentos-externos/:id', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const queryOrc = `
        WITH RECURSIVE ArvoreSetores AS (
            SELECT id, setor_pai_id, nome, CAST(nome AS CHAR(1000)) AS caminho
            FROM setores
            WHERE setor_pai_id IS NULL OR setor_pai_id = 0
            UNION ALL
            SELECT filho.id, filho.setor_pai_id, filho.nome, CONCAT(pai.caminho, ' > ', filho.nome)
            FROM setores filho
            INNER JOIN ArvoreSetores pai ON filho.setor_pai_id = pai.id
        )
        SELECT 
            o.*, 
            fp.nome AS forma_pagamento_nome,
            fp.tipo AS forma_pagamento_tipo,
            fp.ultimos_digitos AS forma_pagamento_digitos,
            IFNULL(o.nota_fiscal_numero, nf.numero_nf) AS nota_fiscal_numero,
            nf.url_danfe AS nf_url_danfe,
            COALESCE(f.nome_fantasia, f.razao_social, 'Prestador Autorizado') AS fornecedor_nome, 
            f.razao_social, 
            f.cnpj, 
            f.telefone, 
            f.email,
            f.contato AS fornecedor_contato,
            f.especialidade AS fornecedor_especialidade,
            COALESCE(s.caminho, 'Geral / Hospital Domingos Lourenço') AS setor_nome_completo,
            u_criador.nome AS criado_por_nome,
            u_aprovador.nome AS aprovado_por_nome
        FROM orcamentos_externos o
        LEFT JOIN fornecedores f ON o.fornecedor_id = f.id
        LEFT JOIN ArvoreSetores s ON o.setor_id = s.id
        LEFT JOIN formas_pagamento fp ON o.forma_pagamento_id = fp.id
        LEFT JOIN notas_fiscais nf ON o.nota_fiscal_id = nf.id
        LEFT JOIN usuarios u_criador ON o.criado_por_id = u_criador.id
        LEFT JOIN usuarios u_aprovador ON o.aprovado_por_id = u_aprovador.id
        WHERE o.id = ?
    `;

    db.query(queryOrc, [req.params.id], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!rows || rows.length === 0) {
            return res.status(404).json({ error: 'Orçamento não encontrado.' });
        }

        const orcamento = rows[0];

        const queryItens = `
            WITH RECURSIVE ArvoreSetoresItens AS (
                SELECT id, setor_pai_id, nome, CAST(nome AS CHAR(1000)) AS caminho
                FROM setores
                WHERE setor_pai_id IS NULL OR setor_pai_id = 0
                UNION ALL
                SELECT filho.id, filho.setor_pai_id, filho.nome, CONCAT(pai.caminho, ' > ', filho.nome)
                FROM setores filho
                INNER JOIN ArvoreSetoresItens pai ON filho.setor_pai_id = pai.id
            )
            SELECT 
                oi.*, 
                COALESCE(oi.item_titulo, c.titulo, 'Serviço Predial / Infraestrutura') AS titulo_exibicao,
                c.descricao_problema AS chamado_problema,
                e.nome AS equipamento_nome, 
                e.patrimonio, 
                e.num_serie,
                e.modelo AS equipamento_modelo,
                COALESCE(s_item.caminho, s_os.caminho, 'Hospital Domingos Lourenço') AS item_setor_completo
            FROM orcamentos_externos_itens oi
            LEFT JOIN chamados c ON oi.chamado_id = c.id
            LEFT JOIN equipamentos e ON COALESCE(oi.equipamento_id, c.equipamento_id) = e.id
            LEFT JOIN ArvoreSetoresItens s_os ON c.setor_id = s_os.id
            LEFT JOIN ArvoreSetoresItens s_item ON oi.setor_id = s_item.id
            WHERE oi.orcamento_id = ?
            ORDER BY oi.id ASC
        `;

        db.query(queryItens, [req.params.id], (errItens, itens) => {
            if (errItens) return res.status(500).json({ error: errItens.message });
            res.json({ orcamento, itens: itens || [] });
        });
    });
});

// 5. Aprovação Financeira com Meio de Pagamento + Separação Contábil Estrita (Transacional)
app.patch('/api/orcamentos-externos/:id/aprovar', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const orcamentoId = Number(req.params.id);
    const usuarioId = Number(req.headers['x-usuario-id'] || 1);
    const { forma_pagamento_id, parcelas, forma_pagamento, justificativa } = req.body;

    const v_fp = forma_pagamento_id && forma_pagamento_id !== '' ? Number(forma_pagamento_id) : null;
    const v_parcelas = parcelas ? Math.max(1, Number(parcelas)) : 1;

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        const queryBusca = `
            SELECT o.*, 
                   COALESCE(f.nome_fantasia, f.razao_social, 'Prestador Avulso') AS fornecedor_nome,
                   COALESCE(s.nome, 'Manutenção Geral') AS setor_nome
            FROM orcamentos_externos o
            LEFT JOIN fornecedores f ON o.fornecedor_id = f.id
            LEFT JOIN setores s ON o.setor_id = s.id
            WHERE o.id = ? FOR UPDATE
        `;

        conn.query(queryBusca, [orcamentoId], (errBusca, rows) => {
            if (errBusca || !rows || rows.length === 0) {
                return conn.rollback(() => { conn.release(); res.status(404).json({ error: 'Orçamento não encontrado.' }); });
            }

            const orc = rows[0];

            if (orc.status === 'Aprovado Financeiro') {
                return conn.rollback(() => { conn.release(); res.status(400).json({ error: 'Este orçamento já foi aprovado anteriormente.' }); });
            }

            const queryUpdate = `
                UPDATE orcamentos_externos 
                SET status = 'Aprovado Financeiro',
                    forma_pagamento_id = ?,
                    parcelas = ?,
                    aprovado_por_id = ?,
                    data_aprovacao = NOW(),
                    justificativa_aprovacao = ?
                WHERE id = ?
            `;

            conn.query(queryUpdate, [v_fp, v_parcelas, usuarioId, justificativa || 'Aprovado para execução imediata', orcamentoId], (errUp) => {
                if (errUp) {
                    return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });
                }

                const queryItens = `
                    SELECT oi.*, c.equipamento_id AS eq_chamado 
                    FROM orcamentos_externos_itens oi
                    LEFT JOIN chamados c ON oi.chamado_id = c.id
                    WHERE oi.orcamento_id = ?
                `;

                conn.query(queryItens, [orcamentoId], (errItens, itens) => {
                    if (errItens) {
                        return conn.rollback(() => { conn.release(); res.status(500).json({ error: errItens.message }); });
                    }

                    const listaItens = itens || [];
                    const tarefas = [];

                    // 1. Apenas itens estruturais/prediais puros (sem OS e sem ativo) geram Despesa Predial
                    const itensPrediaisPuros = listaItens.filter(i => !i.chamado_id && !i.equipamento_id && !i.eq_chamado);
                    const totalPredialReal = itensPrediaisPuros.reduce((acc, it) => acc + Number(it.valor_unitario || 0), 0);

                    if (totalPredialReal > 0) {
                        tarefas.push(new Promise((resolve, reject) => {
                            const queryDespesa = `
                                INSERT INTO despesas_prediais 
                                (orcamento_id, setor_id, fornecedor_id, codigo_referencia, categoria, descricao, valor_total, forma_pagamento, forma_pagamento_id, data_competencia, status_pagamento, aprovado_por_id)
                                VALUES (?, ?, ?, ?, 'Manutenção Predial / Obras', ?, ?, ?, ?, CURDATE(), 'Pendente', ?)
                            `;
                            const desc = `Serviço Estrutural/Predial: ${orc.fornecedor_nome} (Lote ${orc.codigo_orcamento})`;

                            conn.query(queryDespesa, [
                                orcamentoId,
                                orc.setor_id || null,
                                orc.fornecedor_id,
                                orc.codigo_orcamento,
                                desc,
                                totalPredialReal,
                                forma_pagamento || orc.observacoes || 'Conforme Autorização Financeira',
                                v_fp,
                                usuarioId
                            ], (errDp) => (errDp ? reject(errDp) : resolve()));
                        }));
                    }

                    // 2. Apropria custos nas OSs e no Prontuário de cada Equipamento
                    listaItens.forEach(item => {
                        const valorItem = Number(item.valor_unitario) || 0;

                        if (item.chamado_id) {
                            tarefas.push(new Promise((resolve, reject) => {
                                conn.query(
                                    `UPDATE chamados SET custo_servico = ?, fornecedor_id = ?, status = 'Em Atendimento' WHERE id = ?`,
                                    [valorItem, orc.fornecedor_id, item.chamado_id],
                                    (errCh) => {
                                        if (errCh) return reject(errCh);
                                        conn.query(
                                            `INSERT INTO chamados_historico (chamado_id, tecnico_nome, texto_historico, status_momento, data_registro) VALUES (?, 'Financeiro', ?, 'Em Atendimento', NOW())`,
                                            [item.chamado_id, `✅ [ORÇAMENTO APROVADO] Lote ${orc.codigo_orcamento} aprovado (${v_parcelas}x) — R$ ${valorItem.toFixed(2)}. Serviço autorizado.`],
                                            (errH) => (errH ? reject(errH) : resolve())
                                        );
                                    }
                                );
                            }));
                        }

                        const equipId = item.equipamento_id || item.eq_chamado;
                        if (equipId) {
                            tarefas.push(new Promise((resolve, reject) => {
                                const descLog = `Orçamento Aprovado: ${orc.codigo_orcamento} | ${item.item_titulo || 'Manutenção Externa'} — Prestador: ${orc.fornecedor_nome} (R$ ${valorItem.toFixed(2)})`;
                                conn.query(
                                    `INSERT INTO equipamentos_historico (equipamento_id, descricao_log, tecnico_nome, status_anterior, status_novo, data_movimentacao)
                                     VALUES (?, ?, 'Financeiro', 'Em Manutenção', 'Aprovado Orçamento', NOW())`,
                                    [equipId, descLog],
                                    (errEqH) => (errEqH ? reject(errEqH) : resolve())
                                );
                            }));
                        }
                    });

                    Promise.all(tarefas)
                        .then(() => {
                            conn.commit((errCommit) => {
                                if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                                conn.release();
                                res.json({
                                    success: true,
                                    message: `Orçamento ${orc.codigo_orcamento} aprovado e vinculado ao meio de pagamento! 💰✅`
                                });
                            });
                        })
                        .catch((errTask) => {
                            conn.rollback(() => { conn.release(); res.status(500).json({ error: errTask.message }); });
                        });
                });
            });
        });
    });
});

// 6. Vincular Nota Fiscal diretamente ao Orçamento Externo (pós-aprovação)
app.patch('/api/orcamentos-externos/:id/vincular-nf', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const orcamentoId = Number(req.params.id);
    const { nota_fiscal_id, nota_fiscal_numero } = req.body;

    const v_nf_id = nota_fiscal_id && nota_fiscal_id !== '' ? Number(nota_fiscal_id) : null;
    const v_nf_num = nota_fiscal_numero ? String(nota_fiscal_numero).trim() : null;

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        conn.query(
            `UPDATE orcamentos_externos SET nota_fiscal_id = ?, nota_fiscal_numero = ? WHERE id = ?`,
            [v_nf_id, v_nf_num, orcamentoId],
            (errUp) => {
                if (errUp) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });

                if (v_nf_id) {
                    conn.query(
                        `UPDATE notas_fiscais SET orcamento_externo_id = ? WHERE id = ?`,
                        [orcamentoId, v_nf_id],
                        () => {
                            conn.commit((errCommit) => {
                                if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                                conn.release();
                                res.json({ success: true, message: 'Nota Fiscal vinculada ao orçamento com sucesso! 🧾✅' });
                            });
                        }
                    );
                } else {
                    conn.commit((errCommit) => {
                        if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                        conn.release();
                        res.json({ success: true, message: 'Referência fiscal atualizada!' });
                    });
                }
            }
        );
    });
});

// 7. Atualizar orçamento existente (Misto ou Lote) - Transacional
app.put('/api/orcamentos-externos/:id', permitirApenas(['admin', 'coordenador']), uploadOrcamento.single('anexo'), (req, res) => {
    const orcamentoId = Number(req.params.id);
    const { fornecedor_id, setor_id, observacoes } = req.body;
    let itens = [];

    try {
        itens = typeof req.body.itens === 'string' ? JSON.parse(req.body.itens) : (req.body.itens || []);
    } catch {
        return res.status(400).json({ error: 'Formato de itens inválido na requisição.' });
    }

    if (!fornecedor_id || !Array.isArray(itens) || itens.length === 0) {
        return res.status(400).json({ error: 'Fornecedor e itens são obrigatórios para atualização.' });
    }

    const v_fornecedor = Number(fornecedor_id);
    const v_setor = setor_id && setor_id !== "" && setor_id !== "null" ? Number(setor_id) : null;
    const anexoUrlNovo = req.file ? `/uploads/orcamentos/${req.file.filename}` : null;
    const valorTotal = itens.reduce((acc, it) => acc + (Number(it.valor_unitario) || 0), 0);

    const temOS = itens.some(i => i.chamado_id);
    const temAvulso = itens.some(i => !i.chamado_id);
    const tipoOrcamento = temOS && temAvulso ? 'misto' : (temOS ? 'os' : 'avulso');

    db.beginTransaction((err, conn) => {
        if (err) return res.status(500).json({ error: err.message });

        conn.query(`SELECT status FROM orcamentos_externos WHERE id = ? FOR UPDATE`, [orcamentoId], (errV, rowsV) => {
            if (errV || !rowsV || rowsV.length === 0) {
                return conn.rollback(() => { conn.release(); res.status(404).json({ error: 'Orçamento não encontrado.' }); });
            }

            if (rowsV[0].status === 'Aprovado Financeiro') {
                return conn.rollback(() => { conn.release(); res.status(400).json({ error: 'Não é permitido editar um orçamento que já foi Aprovado pelo Financeiro.' }); });
            }

            const queryMestre = `
                UPDATE orcamentos_externos 
                SET fornecedor_id = ?,
                    setor_id = ?,
                    valor_total = ?,
                    tipo_orcamento = ?,
                    observacoes = ?,
                    anexo_url = COALESCE(?, anexo_url)
                WHERE id = ?
            `;

            conn.query(queryMestre, [v_fornecedor, v_setor, valorTotal, tipoOrcamento, observacoes || null, anexoUrlNovo, orcamentoId], (errUp) => {
                if (errUp) {
                    return conn.rollback(() => { conn.release(); res.status(500).json({ error: errUp.message }); });
                }

                conn.query(`DELETE FROM orcamentos_externos_itens WHERE orcamento_id = ?`, [orcamentoId], (errDel) => {
                    if (errDel) {
                        return conn.rollback(() => { conn.release(); res.status(500).json({ error: errDel.message }); });
                    }

                    const valuesItens = itens.map(item => [
                        orcamentoId,
                        item.chamado_id ? Number(item.chamado_id) : null,
                        item.item_titulo || (item.chamado_id ? `OS #${item.chamado_id} - ${item.equipamento_nome || ''}` : 'Serviço Predial / Avulso'),
                        item.setor_id ? Number(item.setor_id) : v_setor,
                        item.equipamento_id ? Number(item.equipamento_id) : null,
                        item.descricao_proposta || '',
                        Number(item.valor_unitario) || 0
                    ]);

                    const queryItens = `
                        INSERT INTO orcamentos_externos_itens 
                        (orcamento_id, chamado_id, item_titulo, setor_id, equipamento_id, descricao_proposta, valor_unitario)
                        VALUES ?
                    `;

                    conn.query(queryItens, [valuesItens], (errItens) => {
                        if (errItens) {
                            return conn.rollback(() => { conn.release(); res.status(500).json({ error: errItens.message }); });
                        }

                        const tarefasOS = itens
                            .filter(item => item.chamado_id)
                            .map(item => new Promise((resolve, reject) => {
                                conn.query(
                                    `UPDATE chamados SET custo_servico = ?, fornecedor_id = ? WHERE id = ?`,
                                    [Number(item.valor_unitario) || 0, v_fornecedor, Number(item.chamado_id)],
                                    (errCh) => (errCh ? reject(errCh) : resolve())
                                );
                            }));

                        Promise.all(tarefasOS)
                            .then(() => {
                                conn.commit((errCommit) => {
                                    if (errCommit) return conn.rollback(() => { conn.release(); res.status(500).json({ error: errCommit.message }); });
                                    conn.release();
                                    res.json({ success: true, message: 'Orçamento atualizado com sucesso!' });
                                });
                            })
                            .catch((errTask) => {
                                conn.rollback(() => { conn.release(); res.status(500).json({ error: errTask.message }); });
                            });
                    });
                });
            });
        });
    });
});

// =========================================================================
// MÓDULO: ANEXOS & COTAÇÕES DE SOLICITAÇÕES DE COMPRA (FASE 2)
// =========================================================================

// 1. Listar anexos de uma solicitação de compra
app.get('/api/solicitacoes-compra/:id/anexos', permitirApenas(['admin', 'coordenador', 'tecnico', 'usuario']), (req, res) => {
    const { id } = req.params;
    const query = `
        SELECT id, solicitacao_id, arquivo_nome, nome_original, data_upload 
        FROM solicitacoes_compra_anexos 
        WHERE solicitacao_id = ? 
        ORDER BY id DESC
    `;
    db.query(query, [id], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results || []);
    });
});

// 2. Fazer upload de múltiplos arquivos/cotações (PDF ou Imagens) para a solicitação
app.post('/api/solicitacoes-compra/:id/anexos', permitirApenas(['admin', 'coordenador', 'tecnico']), uploadDocumento.array('arquivos', 5), (req, res) => {
    const { id } = req.params;

    if (!req.files || req.files.length === 0) {
        return res.status(400).json({ error: "Nenhum arquivo enviado." });
    }

    const values = req.files.map(file => [
        Number(id),
        file.originalname,
        `/uploads/${file.filename}`
    ]);

    const query = `INSERT INTO solicitacoes_compra_anexos (solicitacao_id, nome_original, arquivo_nome, data_upload) VALUES ?`;

    db.query(query, [values], (err, result) => {
        if (err) {
            console.error("❌ Erro ao anexar cotações na compra:", err.message);
            return res.status(500).json({ error: err.message });
        }
        res.status(201).json({ 
            message: `${req.files.length} anexo(s) adicionado(s) com sucesso! 📎📄`, 
            total_adicionados: req.files.length 
        });
    });
});

// 3. Excluir anexo da solicitação
app.delete('/api/solicitacoes-compra/anexos/:anexo_id', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { anexo_id } = req.params;
    db.query("DELETE FROM solicitacoes_compra_anexos WHERE id = ?", [anexo_id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: "Anexo removido com sucesso!" });
    });
});

// ==========================================
// 🔍 1. DADOS DO EXTRATO CONSOLIDADO DO FORNECEDOR (JSON PARA A TELA)
// ==========================================
app.get('/api/fornecedores/:id/extrato-completo', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const fornecedorId = req.params.id;
    const { data_inicio, data_fim } = req.query;

    const dataInicio = data_inicio || '2000-01-01';
    const dataFim = data_fim || '2099-12-31';

    const queryFornecedor = `SELECT *, COALESCE(nome_fantasia, razao_social) AS nome_referencia FROM fornecedores WHERE id = ?`;

    db.query(queryFornecedor, [fornecedorId], (errForn, rowsForn) => {
        if (errForn || rowsForn.length === 0) {
            return res.status(404).json({ error: 'Fornecedor não encontrado.' });
        }

        const fornecedor = rowsForn[0];
        const nomeParaBusca = fornecedor.nome_referencia;

        const queryChamados = `
            SELECT c.id, c.titulo, c.status, 
                   COALESCE(NULLIF(c.valor_servico_externo, 0), NULLIF(c.custo_servico, 0), c.custo_total, 0.00) AS custo_servico,
                   c.data_abertura, c.data_conclusao, c.numero_nf_retorno,
                   e.nome AS equipamento_nome, e.patrimonio, s.nome AS setor_nome
            FROM chamados c
            LEFT JOIN equipamentos e ON c.equipamento_id = e.id
            LEFT JOIN setores s ON c.setor_id = s.id
            WHERE (c.fornecedor_id = ? OR c.fornecedor_externo_id = ?)
              AND DATE(c.data_abertura) BETWEEN ? AND ?
            ORDER BY c.id DESC
        `;

        const queryOrcamentos = `
            SELECT o.id, o.codigo_orcamento, o.data_emissao, o.valor_total, o.status, o.tipo_orcamento,
                   o.observacoes, o.anexo_url, s.nome AS setor_nome,
                   (SELECT COUNT(*) FROM orcamentos_externos_itens oi WHERE oi.orcamento_id = o.id) AS total_itens
            FROM orcamentos_externos o
            LEFT JOIN setores s ON o.setor_id = s.id
            WHERE o.fornecedor_id = ?
              AND DATE(o.data_emissao) BETWEEN ? AND ?
            ORDER BY o.id DESC
        `;

        const queryNotas = `
            SELECT id, numero_nf, serie, chave_acesso, data_emissao, data_recebimento, 
                   valor_total, descricao, status, url_danfe, url_xml
            FROM notas_fiscais
            WHERE fornecedor_id = ?
              AND DATE(data_emissao) BETWEEN ? AND ?
            ORDER BY id DESC
        `;

        const queryDespesas = `
            SELECT dp.id, dp.codigo_referencia, dp.categoria, dp.descricao, dp.valor_total,
                   dp.forma_pagamento, dp.data_competencia, dp.status_pagamento, s.nome AS setor_nome
            FROM despesas_prediais dp
            LEFT JOIN setores s ON dp.setor_id = s.id
            WHERE dp.fornecedor_id = ?
              AND DATE(dp.data_competencia) BETWEEN ? AND ?
            ORDER BY dp.id DESC
        `;

        const querySaidasProntuario = `
            SELECT eh.id, eh.equipamento_id, eh.status_anterior, eh.status_novo, 
                   eh.descricao_log, eh.tecnico_nome, eh.data_movimentacao,
                   e.nome AS equipamento_nome, e.patrimonio, e.modelo,
                   COALESCE(e.status, eh.status_novo) AS status_atual_equipamento,
                   s.nome AS setor_nome,
                   (
                       SELECT MIN(eh_ret.data_movimentacao) 
                       FROM equipamentos_historico eh_ret 
                       WHERE eh_ret.equipamento_id = eh.equipamento_id 
                         AND eh_ret.id > eh.id
                         AND (eh_ret.descricao_log LIKE '%RETORNO%' OR eh_ret.descricao_log LIKE '%ENTRADA%' OR eh_ret.status_novo IN ('Disponível', 'Operacional', 'Ativo'))
                   ) AS data_retorno,
                   CASE 
                       WHEN COALESCE(e.status, eh.status_novo) IN ('Em Manutenção', 'Em Manutenção Externa') THEN 'Na Rua / Em Manutenção'
                       ELSE 'Retornou à Unidade'
                   END AS situacao_custodia
            FROM equipamentos_historico eh
            INNER JOIN equipamentos e ON eh.equipamento_id = e.id
            LEFT JOIN setores s ON e.setor_id = s.id
            WHERE (eh.descricao_log LIKE CONCAT('%', ?, '%') OR eh.descricao_log LIKE CONCAT('%Fornecedor ID: ', ?, '%'))
              AND (eh.descricao_log LIKE '%SAÍDA EXTERNA%' OR eh.descricao_log LIKE '%SAIDA EXTERNA%' OR eh.descricao_log LIKE '%Enviado para%')
              AND DATE(eh.data_movimentacao) BETWEEN ? AND ?
            ORDER BY eh.data_movimentacao DESC
        `;

        db.query(queryChamados, [fornecedorId, fornecedorId, dataInicio, dataFim], (errCh, chamados) => {
            if (errCh) return res.status(500).json({ error: errCh.message });

            db.query(queryOrcamentos, [fornecedorId, dataInicio, dataFim], (errOrc, orcamentos) => {
                if (errOrc) return res.status(500).json({ error: errOrc.message });

                db.query(queryNotas, [fornecedorId, dataInicio, dataFim], (errNf, notas) => {
                    if (errNf) return res.status(500).json({ error: errNf.message });

                    db.query(queryDespesas, [fornecedorId, dataInicio, dataFim], (errDp, despesas) => {
                        if (errDp) return res.status(500).json({ error: errDp.message });

                        db.query(querySaidasProntuario, [nomeParaBusca, fornecedorId, dataInicio, dataFim], (errSp, saidas) => {
                            if (errSp) return res.status(500).json({ error: errSp.message });

                            const totalChamados = (chamados || []).reduce((acc, c) => acc + (Number(c.custo_servico) || 0), 0);
                            const totalOrcamentosAprovados = (orcamentos || [])
                                .filter(o => o.status === 'Aprovado Financeiro')
                                .reduce((acc, o) => acc + (Number(o.valor_total) || 0), 0);
                            const totalNotasFiscais = (notas || []).reduce((acc, n) => acc + (Number(n.valor_total) || 0), 0);
                            const totalDespesasPrediais = (despesas || []).reduce((acc, d) => acc + (Number(d.valor_total) || 0), 0);

                            return res.json({
                                fornecedor,
                                periodo: { data_inicio: dataInicio, data_fim: dataFim },
                                resumo_financeiro: {
                                    total_gasto_chamados: totalChamados,
                                    total_orcamentos_aprovados: totalOrcamentosAprovados,
                                    total_notas_fiscais: totalNotasFiscais,
                                    total_despesas_prediais: totalDespesasPrediais,
                                    total_saidas_prontuario: (saidas || []).length
                                },
                                chamados: chamados || [],
                                orcamentos: orcamentos || [],
                                notas_fiscais: notas || [],
                                despesas_prediais: despesas || [],
                                saidas_externas: saidas || []
                            });
                        });
                    });
                });
            });
        });
    });
});

// ==========================================
// 📊 EXPORTAR AUDITORIA DO FORNECEDOR EM .XLSX (COMPLETO: COM CUSTÓDIA NAS OSs)
// ==========================================
app.get('/api/relatorios/exportar/fornecedor/:id', permitirApenas(['admin', 'coordenador', 'tecnico']), async (req, res) => {
    const fornecedorId = req.params.id;
    const { data_inicio, data_fim } = req.query;

    const dataInicio = data_inicio || '2000-01-01';
    const dataFim = data_fim || '2099-12-31';

    try {
        // 1. Dados cadastrais do fornecedor
        const [rowsForn] = await pool.promise().query(
            "SELECT *, COALESCE(nome_fantasia, razao_social) AS nome_referencia FROM fornecedores WHERE id = ?",
            [fornecedorId]
        );

        if (!rowsForn || rowsForn.length === 0) {
            return res.status(404).json({ error: 'Fornecedor não encontrado.' });
        }

        const fornecedor = rowsForn[0];
        const nomeBusca = fornecedor.nome_referencia;

        // 2. Consultas completas em paralelo com campo de custódia da OS
        const [
            [chamadosReais],
            [saidas],
            [orcamentos],
            [notas],
            [despesas]
        ] = await Promise.all([
            // Ordens de Serviço (Trazendo em_manutencao_externa para definir custódia)
            pool.promise().query(`
                SELECT c.id, c.titulo, c.status, c.em_manutencao_externa, c.data_abertura, c.data_conclusao, 
                       COALESCE(NULLIF(c.valor_servico_externo, 0), NULLIF(c.custo_servico, 0), c.custo_total, 0.00) AS custo_servico,
                       c.numero_nf_retorno, e.nome AS equipamento_nome, e.patrimonio, s.nome AS setor_nome
                FROM chamados c
                LEFT JOIN equipamentos e ON c.equipamento_id = e.id
                LEFT JOIN setores s ON c.setor_id = s.id
                WHERE (c.fornecedor_id = ? OR c.fornecedor_externo_id = ?) 
                  AND DATE(c.data_abertura) BETWEEN ? AND ?
                ORDER BY c.data_abertura DESC
            `, [fornecedorId, fornecedorId, dataInicio, dataFim]),

            // Saídas pelo Prontuário / Custódia Externa
            pool.promise().query(`
                SELECT eh.id, eh.data_movimentacao, eh.descricao_log, eh.tecnico_nome, eh.status_novo,
                       e.nome AS equipamento_nome, e.patrimonio, e.status AS status_atual_equipamento,
                       s.nome AS setor_nome,
                       (
                           SELECT MIN(eh_ret.data_movimentacao) 
                           FROM equipamentos_historico eh_ret 
                           WHERE eh_ret.equipamento_id = eh.equipamento_id 
                             AND eh_ret.id > eh.id
                             AND (eh_ret.descricao_log LIKE '%RETORNO%' OR eh_ret.descricao_log LIKE '%ENTRADA%' OR eh_ret.status_novo IN ('Disponível', 'Operacional', 'Ativo'))
                       ) AS data_retorno,
                       CASE 
                           WHEN e.status IN ('Em Manutenção', 'Em Manutenção Externa') THEN 'Na Rua / Em Manutenção'
                           ELSE 'Retornou à Unidade'
                       END AS situacao_custodia
                FROM equipamentos_historico eh
                INNER JOIN equipamentos e ON eh.equipamento_id = e.id
                LEFT JOIN setores s ON e.setor_id = s.id
                WHERE (eh.descricao_log LIKE CONCAT('%', ?, '%') OR eh.descricao_log LIKE CONCAT('%Fornecedor ID: ', ?, '%'))
                  AND (eh.descricao_log LIKE '%SAÍDA EXTERNA%' OR eh.descricao_log LIKE '%SAIDA EXTERNA%' OR eh.descricao_log LIKE '%Enviado para%')
                  AND DATE(eh.data_movimentacao) BETWEEN ? AND ?
                ORDER BY eh.data_movimentacao DESC
            `, [nomeBusca, fornecedorId, dataInicio, dataFim]),

            // Orçamentos Externos
            pool.promise().query(`
                SELECT o.codigo_orcamento, o.data_emissao, o.tipo_orcamento, o.status, o.valor_total, o.observacoes
                FROM orcamentos_externos o
                WHERE o.fornecedor_id = ? AND DATE(o.data_emissao) BETWEEN ? AND ?
                ORDER BY o.data_emissao DESC
            `, [fornecedorId, dataInicio, dataFim]),

            // Notas Fiscais
            pool.promise().query(`
                SELECT numero_nf, serie, data_emissao, data_recebimento, status, valor_total, descricao
                FROM notas_fiscais
                WHERE fornecedor_id = ? AND DATE(data_emissao) BETWEEN ? AND ?
                ORDER BY data_emissao DESC
            `, [fornecedorId, dataInicio, dataFim]),

            // Despesas Prediais
            pool.promise().query(`
                SELECT dp.codigo_referencia, dp.categoria, dp.descricao, dp.valor_total, dp.forma_pagamento, dp.data_competencia, dp.status_pagamento
                FROM despesas_prediais dp
                WHERE dp.fornecedor_id = ? AND DATE(dp.data_competencia) BETWEEN ? AND ?
                ORDER BY dp.data_competencia DESC
            `, [fornecedorId, dataInicio, dataFim])
        ]);

        // 3. Montagem da Pasta Excel
        const workbook = new ExcelJS.Workbook();
        workbook.creator = 'SEC-H Hospitalar';

        const aplicarCabecalho = (ws, corArgb) => {
            ws.getRow(1).eachCell(cell => {
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: corArgb } };
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
            });
        };

        // =================================================================
        // ⭐ ABA 1: EXTRATO GERAL UNIFICADO (TUDO CRONOLÓGICO)
        // =================================================================
        const wsGeral = workbook.addWorksheet('Extrato Geral');
        wsGeral.columns = [
            { header: 'Tipo de Registro', key: 'origem', width: 24 },
            { header: 'ID / Ref', key: 'referencia', width: 15 },
            { header: 'Data Evento', key: 'data', width: 14 },
            { header: 'Retorno', key: 'data_retorno', width: 14 },
            { header: 'Equipamento / Descrição', key: 'descricao', width: 35 },
            { header: 'Patrimônio', key: 'patrimonio', width: 14 },
            { header: 'Setor', key: 'setor', width: 20 },
            { header: 'Custódia / Situação', key: 'custodia', width: 24 },
            { header: 'Detalhes / Ocorrência', key: 'detalhes', width: 50 },
            { header: 'Valor (R$)', key: 'valor', width: 18 }
        ];
        aplicarCabecalho(wsGeral, 'FF0F172A'); // Slate 900

        const listaUnificada = [];

        // Adiciona Ordens de Serviço (com cálculo de custódia)
        (chamadosReais || []).forEach(c => {
            const naRua = c.status === 'Aguardando Externa' || Number(c.em_manutencao_externa) === 1;
            listaUnificada.push({
                origem: 'Ordem de Serviço (OS)',
                referencia: `#${c.id}`,
                data_raw: new Date(c.data_abertura),
                data: c.data_abertura ? new Date(c.data_abertura).toLocaleDateString('pt-BR') : '',
                data_retorno: c.data_conclusao ? new Date(c.data_conclusao).toLocaleDateString('pt-BR') : 'Ainda na Rua',
                descricao: c.equipamento_nome || c.titulo,
                patrimonio: c.patrimonio || 'S/P',
                setor: c.setor_nome || 'Geral',
                custodia: naRua ? 'Na Rua / Em Manutenção' : 'Retornou à Unidade',
                detalhes: c.titulo,
                valor: Number(c.custo_servico || 0)
            });
        });

        // Adiciona Saídas de Prontuário
        (saidas || []).forEach(s => {
            listaUnificada.push({
                origem: 'Saída pelo Prontuário',
                referencia: `HIST-${s.id}`,
                data_raw: new Date(s.data_movimentacao),
                data: new Date(s.data_movimentacao).toLocaleDateString('pt-BR'),
                data_retorno: s.data_retorno ? new Date(s.data_retorno).toLocaleDateString('pt-BR') : 'Ainda na Rua',
                descricao: s.equipamento_nome,
                patrimonio: s.patrimonio || 'S/P',
                setor: s.setor_nome || 'Geral',
                custodia: s.situacao_custodia,
                detalhes: s.descricao_log,
                valor: 0.00
            });
        });

        // Adiciona Orçamentos
        (orcamentos || []).forEach(o => {
            listaUnificada.push({
                origem: 'Orçamento Comercial',
                referencia: o.codigo_orcamento,
                data_raw: new Date(o.data_emissao),
                data: new Date(o.data_emissao).toLocaleDateString('pt-BR'),
                data_retorno: '---',
                descricao: `Proposta de Serviço (${o.tipo_orcamento})`,
                patrimonio: '---',
                setor: 'Hospital',
                custodia: o.status,
                detalhes: o.observacoes || 'Orçamento cadastrado',
                valor: Number(o.valor_total || 0)
            });
        });

        // Adiciona Notas Fiscais
        (notas || []).forEach(n => {
            listaUnificada.push({
                origem: 'Nota Fiscal',
                referencia: `NF #${n.numero_nf}`,
                data_raw: new Date(n.data_emissao),
                data: new Date(n.data_emissao).toLocaleDateString('pt-BR'),
                data_retorno: n.data_recebimento ? new Date(n.data_recebimento).toLocaleDateString('pt-BR') : '---',
                descricao: n.descricao || 'Faturamento de Peças/Serviços',
                patrimonio: '---',
                setor: 'Hospital',
                custodia: n.status || 'Emitida',
                detalhes: `Série: ${n.serie || 'Única'}`,
                valor: Number(n.valor_total || 0)
            });
        });

        // Ordenação decrescente por data
        listaUnificada.sort((a, b) => b.data_raw - a.data_raw);

        listaUnificada.forEach(item => {
            const row = wsGeral.addRow({
                origem: item.origem,
                referencia: item.referencia,
                data: item.data,
                data_retorno: item.data_retorno,
                descricao: item.descricao,
                patrimonio: item.patrimonio,
                setor: item.setor,
                custodia: item.custodia,
                detalhes: item.detalhes,
                valor: item.valor
            });
            row.getCell('valor').numFmt = 'R$ #,##0.00';
            
            const cellCustodia = row.getCell('custodia');
            if (item.custodia.includes('Na Rua')) {
                cellCustodia.font = { bold: true, color: { argb: 'FFD97706' } };
            } else if (item.custodia.includes('Retornou')) {
                cellCustodia.font = { bold: true, color: { argb: 'FF059669' } };
            }
        });

        // =================================================================
        // 🎫 ABA 2: APENAS ORDENS DE SERVIÇO (COM CUSTÓDIA)
        // =================================================================
        const wsChamados = workbook.addWorksheet('Ordens de Serviço');
        wsChamados.columns = [
            { header: 'Nº OS', key: 'id', width: 12 },
            { header: 'Data Abertura', key: 'data_abertura', width: 16 },
            { header: 'Data Conclusão', key: 'data_conclusao', width: 16 },
            { header: 'Equipamento / Ativo', key: 'equipamento_nome', width: 30 },
            { header: 'Patrimônio', key: 'patrimonio', width: 14 },
            { header: 'Setor', key: 'setor_nome', width: 22 },
            { header: 'Custódia Atual', key: 'custodia', width: 24 },
            { header: 'Status OS', key: 'status', width: 18 },
            { header: 'Assunto / Ocorrência', key: 'titulo', width: 45 },
            { header: 'NF Retorno', key: 'numero_nf_retorno', width: 16 },
            { header: 'Custo Serviço (R$)', key: 'custo_servico', width: 18 }
        ];
        aplicarCabecalho(wsChamados, 'FF2563EB'); // Azul Royal

        (chamadosReais || []).forEach(c => {
            const naRua = c.status === 'Aguardando Externa' || Number(c.em_manutencao_externa) === 1;
            const situacaoCustodia = naRua ? 'Na Rua / Em Manutenção' : 'Retornou à Unidade';

            const row = wsChamados.addRow({
                id: `#${c.id}`,
                data_abertura: c.data_abertura ? new Date(c.data_abertura).toLocaleDateString('pt-BR') : '',
                data_conclusao: c.data_conclusao ? new Date(c.data_conclusao).toLocaleDateString('pt-BR') : 'Pendente',
                equipamento_nome: c.equipamento_nome || 'Infraestrutura Predial',
                patrimonio: c.patrimonio || 'S/P',
                setor_nome: c.setor_nome || 'Geral',
                custodia: situacaoCustodia,
                status: c.status,
                titulo: c.titulo,
                numero_nf_retorno: c.numero_nf_retorno || '---',
                custo_servico: Number(c.custo_servico || 0)
            });

            row.getCell('custo_servico').numFmt = 'R$ #,##0.00';

            const cellCustodia = row.getCell('custodia');
            if (naRua) {
                cellCustodia.font = { bold: true, color: { argb: 'FFD97706' } }; // Âmbar
            } else {
                cellCustodia.font = { bold: true, color: { argb: 'FF059669' } }; // Verde
            }
        });

        // =================================================================
        // 🚚 ABA 3: APENAS SAÍDAS PELO PRONTUÁRIO
        // =================================================================
        const wsSaidas = workbook.addWorksheet('Saídas pelo Prontuário');
        wsSaidas.columns = [
            { header: 'Data/Hora Saída', key: 'data_saida', width: 20 },
            { header: 'Data Retorno', key: 'data_retorno', width: 20 },
            { header: 'Equipamento', key: 'equipamento', width: 30 },
            { header: 'Patrimônio', key: 'patrimonio', width: 14 },
            { header: 'Setor Origem', key: 'setor', width: 20 },
            { header: 'Custódia Atual', key: 'custodia', width: 24 },
            { header: 'Técnico Responsável', key: 'tecnico', width: 22 },
            { header: 'Motivo / Detalhes da Saída', key: 'motivo', width: 50 }
        ];
        aplicarCabecalho(wsSaidas, 'FF7C3AED'); // Roxo

        (saidas || []).forEach(s => {
            const naRua = s.situacao_custodia === 'Na Rua / Em Manutenção' || ['Em Manutenção', 'Em Manutenção Externa'].includes(s.status_atual_equipamento);
            const row = wsSaidas.addRow({
                data_saida: new Date(s.data_movimentacao).toLocaleString('pt-BR'),
                data_retorno: s.data_retorno ? new Date(s.data_retorno).toLocaleString('pt-BR') : 'Ainda na Rua',
                equipamento: s.equipamento_nome,
                patrimonio: s.patrimonio || 'S/P',
                setor: s.setor_nome || 'Geral',
                custodia: s.situacao_custodia,
                tecnico: s.tecnico_nome || 'Sistema',
                motivo: s.descricao_log
            });

            const cellCustodia = row.getCell('custodia');
            if (naRua) {
                cellCustodia.font = { bold: true, color: { argb: 'FFD97706' } };
            } else {
                cellCustodia.font = { bold: true, color: { argb: 'FF059669' } };
            }
        });

        // =================================================================
        // 📑 ABA 4: ORÇAMENTOS E LOTES
        // =================================================================
        const wsOrcamentos = workbook.addWorksheet('Orçamentos & Lotes');
        wsOrcamentos.columns = [
            { header: 'Código Lote', key: 'codigo_orcamento', width: 18 },
            { header: 'Data Emissão', key: 'data_emissao', width: 16 },
            { header: 'Tipo', key: 'tipo_orcamento', width: 16 },
            { header: 'Status Financeiro', key: 'status', width: 22 },
            { header: 'Observações / Proposta', key: 'observacoes', width: 45 },
            { header: 'Valor Total (R$)', key: 'valor_total', width: 18 }
        ];
        aplicarCabecalho(wsOrcamentos, 'FF059669'); // Esmeralda

        (orcamentos || []).forEach(o => {
            const row = wsOrcamentos.addRow({
                codigo_orcamento: o.codigo_orcamento,
                data_emissao: o.data_emissao ? new Date(o.data_emissao).toLocaleDateString('pt-BR') : '',
                tipo_orcamento: o.tipo_orcamento,
                status: o.status,
                observacoes: o.observacoes || '---',
                valor_total: Number(o.valor_total || 0)
            });
            row.getCell('valor_total').numFmt = 'R$ #,##0.00';
        });

        // =================================================================
        // 🧾 ABA 5: NOTAS FISCAIS
        // =================================================================
        const wsNotas = workbook.addWorksheet('Notas Fiscais');
        wsNotas.columns = [
            { header: 'Número NF', key: 'numero_nf', width: 16 },
            { header: 'Série', key: 'serie', width: 10 },
            { header: 'Data Emissão', key: 'data_emissao', width: 16 },
            { header: 'Data Recebimento', key: 'data_recebimento', width: 18 },
            { header: 'Status', key: 'status', width: 16 },
            { header: 'Descrição / Material', key: 'descricao', width: 40 },
            { header: 'Valor Total (R$)', key: 'valor_total', width: 18 }
        ];
        aplicarCabecalho(wsNotas, 'FF0284C7'); // Azul Céu

        (notas || []).forEach(n => {
            const row = wsNotas.addRow({
                numero_nf: n.numero_nf,
                serie: n.serie || 'Única',
                data_emissao: n.data_emissao ? new Date(n.data_emissao).toLocaleDateString('pt-BR') : '',
                data_recebimento: n.data_recebimento ? new Date(n.data_recebimento).toLocaleDateString('pt-BR') : '',
                status: n.status || 'Registrada',
                descricao: n.descricao || '---',
                valor_total: Number(n.valor_total || 0)
            });
            row.getCell('valor_total').numFmt = 'R$ #,##0.00';
        });

        // =================================================================
        // 🏢 ABA 6: DESPESAS PREDIAIS
        // =================================================================
        const wsDespesas = workbook.addWorksheet('Despesas Prediais');
        wsDespesas.columns = [
            { header: 'Código Ref', key: 'codigo_referencia', width: 18 },
            { header: 'Categoria', key: 'categoria', width: 22 },
            { header: 'Descrição do Serviço', key: 'descricao', width: 45 },
            { header: 'Competência', key: 'data_competencia', width: 16 },
            { header: 'Forma de Pagamento', key: 'forma_pagamento', width: 22 },
            { header: 'Status Pagamento', key: 'status_pagamento', width: 18 },
            { header: 'Valor Total (R$)', key: 'valor_total', width: 18 }
        ];
        aplicarCabecalho(wsDespesas, 'FFD97706'); // Âmbar Escuro

        (despesas || []).forEach(d => {
            const row = wsDespesas.addRow({
                codigo_referencia: d.codigo_referencia || '---',
                categoria: d.categoria || 'Geral',
                descricao: d.descricao || '---',
                data_competencia: d.data_competencia ? new Date(d.data_competencia).toLocaleDateString('pt-BR') : '',
                forma_pagamento: d.forma_pagamento || 'A Combinar',
                status_pagamento: d.status_pagamento || 'Pendente',
                valor_total: Number(d.valor_total || 0)
            });
            row.getCell('valor_total').numFmt = 'R$ #,##0.00';
        });

        // Envio do arquivo
        const filename = `auditoria_completa_${nomeBusca.replace(/[^a-zA-Z0-9]/g, '_')}_${new Date().toISOString().slice(0, 10)}.xlsx`;
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

        await workbook.xlsx.write(res);
        res.end();

    } catch (err) {
        console.error("❌ Erro ao exportar auditoria completa XLSX:", err);
        res.status(500).json({ error: "Falha interna ao gerar planilha Excel." });
    }
});

// =========================================================================
// CRON JOB AUTOMÁTICO: ALERTA DE MANUTENÇÕES PLANEJADAS VIA TELEGRAM (BLINDADO)
// =========================================================================
setInterval(() => {
    // 1. Seleciona manutenções agendadas que faltam cerca de 10 minutos e ainda não alertaram
    const queryVerificacao = `
        SELECT mp.*, s.nome AS setor_nome, e.nome AS equipamento_nome, e.patrimonio AS equipamento_patrimonio
        FROM manutencoes_planejadas mp
        LEFT JOIN setores s ON s.id = mp.setor_id
        LEFT JOIN equipamentos e ON e.id = mp.equipamento_id
        WHERE mp.status = 'Agendado'
          AND (mp.alerta_enviado IS NULL OR mp.alerta_enviado = 0)
          AND TIMESTAMP(mp.data_programada, IFNULL(mp.hora_programada, '08:00:00')) 
              BETWEEN DATE_SUB(NOW(), INTERVAL 2 MINUTE) AND DATE_ADD(NOW(), INTERVAL 12 MINUTE)
    `;

    db.query(queryVerificacao, (err, rows) => {
        if (!err && rows && rows.length > 0) {
            rows.forEach(plano => {
                // 2. Marca imediatamente como enviado para evitar loop/duplicidade no próximo minuto
                db.query("UPDATE manutencoes_planejadas SET alerta_enviado = 1 WHERE id = ?", [plano.id], (errUp) => {
                    if (errUp) {
                        console.error(`⚠️ Erro ao atualizar flag de alerta da OS planejada #${plano.id}:`, errUp.message);
                        return;
                    }

                    const dataFmt = plano.data_programada.split('-').reverse().join('/');
                    const horaFmt = plano.hora_programada ? plano.hora_programada.slice(0, 5) : 'Horário comercial';
                    
                    const textoAlerta = 
                        `⏰ *LEMBRETE DE MANUTENÇÃO PLANEJADA* ⏰\n\n` +
                        `📌 *Ação:* ${plano.titulo}\n` +
                        `📍 *Setor:* ${plano.setor_nome || 'Geral'}\n` +
                        `⚙️ *Ativo:* ${plano.equipamento_nome ? `${plano.equipamento_nome} (PAT: ${plano.equipamento_patrimonio || 'S/P'})` : 'Estrutura / Geral'}\n` +
                        `📅 *Data/Hora:* ${dataFmt} às ${horaFmt}\n` +
                        `⚠️ *Início em breve (cerca de 10 minutos)!*`;

                    enviarTelegram(textoAlerta);
                });
            });
        }
    });
}, 60 * 1000); // Roda a verificação a cada 1 minuto de forma leve

app.get("/api/estoque/:id/historico-saidas", (req, res) => {
  const { id } = req.params;

  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");

  const query = `
    SELECT 
      ci.id,
      ci.quantidade,
      ci.valor_unitario_na_epoca,
      ci.data_uso AS data_saida,
      ci.chamado_id,
      COALESCE(c.titulo, 'Atendimento OS') AS chamado_titulo,
      COALESCE(s.nome, c.nome_setor, 'Setor Não Informado') AS setor_nome,
      COALESCE(c.tecnico_responsavel, c.nome_tecnico, 'Técnico') AS tecnico_nome
    FROM chamados_itens ci
    LEFT JOIN chamados c ON ci.chamado_id = c.id
    LEFT JOIN setores s ON c.setor_id = s.id
    WHERE ci.item_id = ?
    ORDER BY ci.data_uso DESC
  `;

  db.query(query, [id], (err, results) => {
    if (err) {
      console.error("❌ Erro ao buscar histórico de saídas do insumo:", err.message);
      return res.status(500).json({ error: err.message });
    }

    console.log(`[HISTORICO SAIDAS] Item #${id} -> Registros encontrados:`, results ? results.length : 0);
    return res.json(results || []);
  });
});

// =========================================================================
// 🕒 DIÁRIO DE BORDO / LINHA DO TEMPO OPERACIONAL DO PLANTÃO
// =========================================================================
app.get('/api/timeline-operacional', permitirApenas(['admin', 'coordenador', 'tecnico']), (req, res) => {
    const { data_inicio, data_fim, tecnico, status } = req.query;

    // Se não passar data, define o dia de hoje (00:00:00 até 23:59:59)
    const hoje = new Date().toISOString().split('T')[0];
    const inicio = data_inicio ? `${data_inicio} 00:00:00` : `${hoje} 00:00:00`;
    const fim = data_fim ? `${data_fim} 23:59:59` : `${hoje} 23:59:59`;

    // 1. Query dos Eventos Históricos / Ações Técnicas que ocorreram no período
    let sqlEventos = `
        SELECT 
            'acao_tecnica' AS tipo_evento,
            h.id AS evento_id,
            h.chamado_id,
            h.data_registro AS data_hora,
            h.tecnico_nome,
            h.status_momento AS status_resultante,
            h.texto_historico AS descricao,
            h.arquivo_url,
            c.titulo AS chamado_titulo,
            c.prioridade,
            s.nome AS setor_nome,
            e.nome AS equipamento_nome,
            e.patrimonio AS equipamento_patrimonio
        FROM chamados_historico h
        INNER JOIN chamados c ON h.chamado_id = c.id
        LEFT JOIN setores s ON c.setor_id = s.id
        LEFT JOIN equipamentos e ON c.equipamento_id = e.id
        WHERE h.data_registro BETWEEN ? AND ?
    `;

    // 2. Query de Aberturas de Chamados que ocorreram no período
    let sqlAberturas = `
        SELECT 
            'abertura' AS tipo_evento,
            c.id AS evento_id,
            c.id AS chamado_id,
            c.data_abertura AS data_hora,
            COALESCE(u.nome, 'Solicitante') AS tecnico_nome,
            'Aberto' AS status_resultante,
            c.descricao_problema AS descricao,
            c.foto_abertura AS arquivo_url,
            c.titulo AS chamado_titulo,
            c.prioridade,
            s.nome AS setor_nome,
            e.nome AS equipamento_nome,
            e.patrimonio AS equipamento_patrimonio
        FROM chamados c
        LEFT JOIN usuarios u ON COALESCE(c.usuario_abertura_id, c.usuario_id) = u.id
        LEFT JOIN setores s ON c.setor_id = s.id
        LEFT JOIN equipamentos e ON c.equipamento_id = e.id
        WHERE c.data_abertura BETWEEN ? AND ?
    `;

    // União das duas linhas temporais em ordem cronológica
    const sqlTimeline = `
        (${sqlEventos})
        UNION ALL
        (${sqlAberturas})
        ORDER BY data_hora DESC
    `;

    // 3. Resumo/Cards rápidos do dia (Kpis do fechamento do dia)
    const sqlResumo = `
        SELECT
            SUM(CASE WHEN data_abertura BETWEEN ? AND ? THEN 1 ELSE 0 END) AS abertos_no_periodo,
            SUM(CASE WHEN status = 'Em Atendimento' THEN 1 ELSE 0 END) AS em_atendimento_atual,
            SUM(CASE WHEN data_conclusao BETWEEN ? AND ? AND status = 'Concluído' THEN 1 ELSE 0 END) AS concluidos_no_periodo,
            SUM(CASE WHEN (status = 'Aguardando Externa' OR em_manutencao_externa = 1) AND status != 'Concluído' THEN 1 ELSE 0 END) AS em_custodia_externa
        FROM chamados
    `;

    db.query(sqlTimeline, [inicio, fim, inicio, fim], (errTime, timeline) => {
        if (errTime) {
            console.error("❌ Erro ao buscar timeline operacional:", errTime.message);
            return res.status(500).json({ error: errTime.message });
        }

        db.query(sqlResumo, [inicio, fim, inicio, fim], (errRes, resumo) => {
            if (errRes) {
                console.error("❌ Erro ao buscar resumo operacional:", errRes.message);
                return res.status(500).json({ error: errRes.message });
            }

            // Filtros opcionais em memória para técnico ou status caso o usuário refine
            let resultadoFinal = timeline || [];
            if (tecnico && tecnico.trim() !== '') {
                resultadoFinal = resultadoFinal.filter(item => 
                    item.tecnico_nome && item.tecnico_nome.toLowerCase().includes(tecnico.toLowerCase())
                );
            }
            if (status && status !== 'todos') {
                resultadoFinal = resultadoFinal.filter(item => item.status_resultante === status);
            }

            res.json({
                periodo: { inicio, fim },
                resumo: resumo[0] || {
                    abertos_no_periodo: 0,
                    em_atendimento_atual: 0,
                    concluidos_no_periodo: 0,
                    em_custodia_externa: 0
                },
                timeline: resultadoFinal
            });
        });
    });
});

// =========================================================================
// 🔔 ALERTA DIÁRIO DE PREVENTIVAS (PMOC) & CALIBRAÇÕES (ANVISA) VIA TELEGRAM (Às 08:00)
// =========================================================================
let ultimoEnvioCronMatinal = null;

setInterval(() => {
    const agora = new Date();
    const horaAtual = agora.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour12: false });
    const dataAtual = agora.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }); // YYYY-MM-DD no fuso correto

    // Dispara uma vez por dia, na janela entre 08:00 e 08:05
    if (horaAtual >= '08:00:00' && horaAtual <= '08:05:00' && ultimoEnvioCronMatinal !== dataAtual) {
        ultimoEnvioCronMatinal = dataAtual;

        // -------------------------------------------------------------
        // 1. VERIFICAÇÃO DE PREVENTIVAS / PMOC (Restam <= 15 dias ou atrasadas)
        // -------------------------------------------------------------
        const sqlPreventivasCriticas = `
            SELECT 
                e.nome, 
                e.patrimonio, 
                s.nome AS setor_nome,
                DATEDIFF(DATE_ADD(COALESCE(e.data_ultima_preventiva, CURDATE()), INTERVAL e.periodicidade_preventiva DAY), CURDATE()) as dias_restantes
            FROM equipamentos e
            LEFT JOIN setores s ON e.setor_id = s.id
            WHERE e.status IN ('Ativo', 'Em Manutenção', 'Reserva')
              AND e.periodicidade_preventiva > 0
              AND DATEDIFF(DATE_ADD(COALESCE(e.data_ultima_preventiva, CURDATE()), INTERVAL e.periodicidade_preventiva DAY), CURDATE()) <= 15
            ORDER BY dias_restantes ASC
            LIMIT 15;
        `;

        db.query(sqlPreventivasCriticas, (errPrev, rowsPrev) => {
            if (errPrev) {
                console.error("⚠️ Erro ao consultar preventivas no alerta matinal:", errPrev.message);
            } else if (rowsPrev && rowsPrev.length > 0) {
                let msg = `📅 <b>RELATÓRIO DIÁRIO DE PREVENTIVAS / PMOC</b>\n\n`;
                
                rowsPrev.forEach(r => {
                    const statusIcon = r.dias_restantes < 0 
                        ? `🚨 <b>ATRASADA</b> (${Math.abs(r.dias_restantes)}d)` 
                        : r.dias_restantes === 0 
                        ? `⚡ <b>VENCE HOJE</b>` 
                        : `⚠️ Vence em ${r.dias_restantes}d`;

                    msg += `• <b>${r.nome}</b> (PAT: ${r.patrimonio || 'S/P'})\n`;
                    msg += `  📍 Setor: ${r.setor_nome || 'Geral'} | Situação: ${statusIcon}\n\n`;
                });

                msg += `<i>Verifique o cronograma completo no sistema SEC-H.</i>`;
                enviarTelegram(msg);
            }
        });

        // -------------------------------------------------------------
        // 2. VERIFICAÇÃO DE CALIBRAÇÕES / METROLOGIA (Restam <= 30 dias ou vencidas)
        // -------------------------------------------------------------
        const sqlCalibracoesCriticas = `
            SELECT 
                e.nome, 
                e.patrimonio, 
                s.nome AS setor_nome,
                e.data_proxima_calibracao,
                e.certificado_calibracao_atual,
                DATEDIFF(e.data_proxima_calibracao, CURDATE()) AS dias_restantes
            FROM equipamentos e
            LEFT JOIN setores s ON e.setor_id = s.id
            WHERE e.exige_calibracao = 1
              AND e.status NOT IN ('Baixado/Quebrado')
              AND (
                  e.data_proxima_calibracao IS NULL 
                  OR DATEDIFF(e.data_proxima_calibracao, CURDATE()) <= 30
              )
            ORDER BY 
                CASE WHEN e.data_proxima_calibracao IS NULL THEN 0 ELSE 1 END ASC,
                dias_restantes ASC
            LIMIT 15;
        `;

        db.query(sqlCalibracoesCriticas, (errCal, rowsCal) => {
            if (errCal) {
                console.error("⚠️ Erro ao consultar calibrações no alerta matinal:", errCal.message);
            } else if (rowsCal && rowsCal.length > 0) {
                let msgCal = `⚖️ <b>ALERTA DE METROLOGIA & CALIBRAÇÃO (ANVISA)</b>\n\n`;

                rowsCal.forEach(c => {
                    let statusIcon = '';
                    if (!c.data_proxima_calibracao) {
                        statusIcon = `⚠️ <b>PENDENTE DE 1ª CALIBRAÇÃO</b>`;
                    } else if (c.dias_restantes < 0) {
                        statusIcon = `🚨 <b>VENCIDA</b> (${Math.abs(c.dias_restantes)}d atrás)`;
                    } else if (c.dias_restantes === 0) {
                        statusIcon = `⚡ <b>VENCE HOJE</b>`;
                    } else {
                        statusIcon = `⏳ Vence em ${c.dias_restantes} dias`;
                    }

                    msgCal += `• <b>${c.nome}</b> (PAT: ${c.patrimonio || 'S/P'})\n`;
                    msgCal += `  📍 Setor: ${c.setor_nome || 'Geral'} | Situação: ${statusIcon}\n`;
                    if (c.certificado_calibracao_atual) {
                        msgCal += `  📄 Certificado Atual: <code>${c.certificado_calibracao_atual}</code>\n`;
                    }
                    msgCal += `\n`;
                });

                msgCal += `<i>Mantenha os laudos e certificados RBC arquivados no SEC-H.</i>`;
                enviarTelegram(msgCal);
            }
        });
    }
}, 60 * 1000);

// =========================================================================
// 📱 PORTAL RÁPIDO VIA QR CODE DE SETOR (ABERTURA SEM LOGIN)
// =========================================================================

// 1. Consulta o nome hierárquico do setor para exibir na tela do QR Code
app.get('/api/publico/setores/:id', (req, res) => {
    const { id } = req.params;
    const query = `
        WITH RECURSIVE ArvoreSetores AS (
            SELECT id, setor_pai_id, nome, CAST(nome AS CHAR(1000)) as caminho
            FROM setores
            WHERE setor_pai_id IS NULL OR setor_pai_id = 0
            UNION ALL
            SELECT filho.id, filho.setor_pai_id, filho.nome, CONCAT(pai.caminho, ' > ', filho.nome)
            FROM setores filho
            INNER JOIN ArvoreSetores pai ON filho.setor_pai_id = pai.id
        )
        SELECT id, nome, caminho AS setor_completo
        FROM ArvoreSetores
        WHERE id = ?
        LIMIT 1
    `;
    db.query(query, [Number(id)], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!rows || rows.length === 0) return res.status(404).json({ error: "Setor não encontrado." });
        res.json(rows[0]);
    });
});

// 2. Lista pública enxuta de solicitantes (apenas nivel = 'usuario') para autocomplete
app.get('/api/publico/usuarios', (req, res) => {
    // Obs.: se na sua tabela usuarios a coluna se chamar 'telefone' em vez de 'ramal',
    // basta ajustar 'ramal' para 'telefone AS ramal'.
    const query = `
        SELECT id, nome, ramal
        FROM usuarios
        WHERE LOWER(nivel) = 'usuario'
        ORDER BY nome ASC
    `;
    db.query(query, (err, rows) => {
        if (err) {
            // Fallback caso a coluna 'ramal' ainda não exista na tabela usuarios
            if (err.code === 'ER_BAD_FIELD_ERROR') {
                return db.query(
                    "SELECT id, nome, '' AS ramal FROM usuarios WHERE LOWER(nivel) = 'usuario' ORDER BY nome ASC",
                    (err2, rows2) => {
                        if (err2) return res.status(500).json({ error: err2.message });
                        res.json(rows2 || []);
                    }
                );
            }
            return res.status(500).json({ error: err.message });
        }
        res.json(rows || []);
    });
});

// 3. Abertura simplificada de chamado via QR Code (sem exigir login)
app.post('/api/publico/chamados', upload.single('foto'), (req, res) => {
    const { setor_id, descricao_problema, solicitante_identificacao, usuario_abertura_id } = req.body;

    if (!setor_id || !descricao_problema || !descricao_problema.trim()) {
        return res.status(400).json({ error: "Setor e descrição do problema são obrigatórios." });
    }

    const v_setor_id = Number(setor_id);
    const v_usuario_id = usuario_abertura_id && Number(usuario_abertura_id) > 0
        ? Number(usuario_abertura_id)
        : null;

    const descLimpa = descricao_problema.trim();
    const tituloAuto = descLimpa.length > 70 ? `${descLimpa.slice(0, 67)}...` : descLimpa;
    const identificacao = solicitante_identificacao && solicitante_identificacao.trim()
        ? `👤 [ABERTO VIA QR CODE POR: ${solicitante_identificacao.trim()}]\n\n`
        : `📱 [ABERTO VIA QR CODE DO SETOR]\n\n`;

    const relatoFinal = `${identificacao}${descLimpa}`;
    const foto_abertura = req.file ? `/uploads/${req.file.filename}` : null;

    const query = `
        INSERT INTO chamados 
        (setor_id, equipamento_id, usuario_abertura_id, titulo, descricao_problema, prioridade, impacto_assistencial, categoria, tipo_manutencao, foto_abertura, status, data_abertura) 
        VALUES (?, NULL, ?, ?, ?, 'Média', 'Sem Impacto Direto', 'Manutenção', 'Corretiva', ?, 'Aberto', NOW())
    `;

    db.query(query, [v_setor_id, v_usuario_id, tituloAuto, relatoFinal, foto_abertura], (err, result) => {
        if (err) {
            console.error("❌ Erro ao abrir chamado via QR Code:", err.message);
            return res.status(500).json({ error: err.message });
        }

        const novaOsId = result.insertId;

        db.query("SELECT nome FROM setores WHERE id = ?", [v_setor_id], (errSet, resSet) => {
            const nomeSetor = resSet?.[0]?.nome || `Setor #${v_setor_id}`;
            const quemAbriu = solicitante_identificacao?.trim() ? `\n👤 <b>Solicitante:</b> ${solicitante_identificacao.trim()}` : '';
            const textoTelegram =
                `📱 <b>CHAMADO VIA QR CODE</b>\n\n` +
                `🎫 <b>OS:</b> #${novaOsId}\n` +
                `📍 <b>Setor:</b> ${nomeSetor}${quemAbriu}\n` +
                `📝 <b>Relato:</b> ${descLimpa}`;
            enviarTelegram(textoTelegram);
        });

        res.status(201).json({
            message: "Chamado aberto com sucesso!",
            id: novaOsId
        });
    });
});


// 1. Retorna a chave pública VAPID para o navegador registrar o Service Worker
app.get('/api/push/vapid-public-key', (req, res) => {
    if (!process.env.VAPID_PUBLIC_KEY) {
        return res.status(500).json({ error: "VAPID_PUBLIC_KEY não configurada no servidor." });
    }
    res.json({ publicKey: process.env.VAPID_PUBLIC_KEY });
});

// 2. Salva ou atualiza a inscrição do aparelho do técnico
app.post('/api/push/subscribe', (req, res) => {
    const { usuario_id, subscription, dispositivo_info } = req.body;

    if (!usuario_id || !subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
        return res.status(400).json({ error: "Dados de inscrição incompletos." });
    }

    const sql = `
        INSERT INTO push_subscriptions (usuario_id, endpoint, p256dh, auth, dispositivo_info, modo_folga, folga_ate)
        VALUES (?, ?, ?, ?, ?, 0, NULL)
        ON DUPLICATE KEY UPDATE
            p256dh = VALUES(p256dh),
            auth = VALUES(auth),
            dispositivo_info = VALUES(dispositivo_info),
            atualizado_em = NOW()
    `;

    db.query(
        sql,
        [Number(usuario_id), subscription.endpoint, subscription.keys.p256dh, subscription.keys.auth, dispositivo_info || null],
        (err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: "Aparelho inscrito para notificações!" });
        }
    );
});

// 3. Consulta status do aparelho atual (inscrito? em modo folga?)
app.post('/api/push/status', (req, res) => {
    const { usuario_id, endpoint } = req.body;
    if (!usuario_id || !endpoint) {
        return res.json({ inscrito: false, modo_folga: false, folga_ate: null });
    }

    // Reativa se já passou do horário programado
    db.query(
        "UPDATE push_subscriptions SET modo_folga = 0, folga_ate = NULL WHERE usuario_id = ? AND endpoint = ? AND modo_folga = 1 AND folga_ate IS NOT NULL AND folga_ate <= NOW()",
        [Number(usuario_id), endpoint],
        () => {
            db.query(
                "SELECT id, modo_folga, folga_ate FROM push_subscriptions WHERE usuario_id = ? AND endpoint = ? LIMIT 1",
                [Number(usuario_id), endpoint],
                (err, rows) => {
                    if (err || !rows || rows.length === 0) {
                        return res.json({ inscrito: false, modo_folga: false, folga_ate: null });
                    }
                    res.json({
                        inscrito: true,
                        modo_folga: Boolean(rows[0].modo_folga),
                        folga_ate: rows[0].folga_ate
                    });
                }
            );
        }
    );
});

// 4. Alterna o MODO FOLGA (pausar até reativar manualmente OU por X horas)
app.post('/api/push/modo-folga', (req, res) => {
    const { usuario_id, endpoint, modo_folga, horas_pausa } = req.body;

    if (!usuario_id || !endpoint) {
        return res.status(400).json({ error: "Aparelho não identificado." });
    }

    const ativarFolga = Boolean(modo_folga);
    let folgaAteSql = "NULL";
    const params = [ativarFolga ? 1 : 0];

    if (ativarFolga && horas_pausa && Number(horas_pausa) > 0) {
        folgaAteSql = "DATE_ADD(NOW(), INTERVAL ? HOUR)";
        params.push(Number(horas_pausa));
    }

    params.push(Number(usuario_id), endpoint);

    const sql = `
        UPDATE push_subscriptions
        SET modo_folga = ?, folga_ate = ${folgaAteSql}, atualizado_em = NOW()
        WHERE usuario_id = ? AND endpoint = ?
    `;

    db.query(sql, params, (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: "Ative as notificações neste aparelho primeiro." });
        }
        res.json({
            message: ativarFolga ? "Modo Folga ativado! Você não receberá alertas." : "Plantão ativo! Notificações reativadas.",
            modo_folga: ativarFolga
        });
    });
});

// =========================================================================
// FECHAMENTO DE LOTE DE COMPRAS NO CARTÃO, PARCELAMENTO & CONCILIAÇÃO
// =========================================================================

/**
- Calcula a data de vencimento real de uma parcela no cartão de crédito,
- respeitando dia de fechamento e dia de vencimento cadastrados.
 */
function calcularCicloParcelaCartao(dataCompraStr, diaFechamento, diaVencimento, indiceParcelaZeroBased = 0) {
    const [anoStr, mesStr, diaStr] = String(dataCompraStr).slice(0, 10).split('-');
    const ano = Number(anoStr);
    const mes = Number(mesStr) - 1;
    const dia = Number(diaStr);

    const dFech = Number(diaFechamento) || 10;
    const dVenc = Number(diaVencimento) || 17;

    // Se comprou no dia do fechamento ou depois, vira para o ciclo do mês seguinte
    const virouFatura = dia >= dFech;
    let deslocamentoMes = virouFatura ? 1 : 0;

    // Se o vencimento ocorre no mês seguinte ao fechamento (ex.: fecha dia 25, vence dia 05)
    if (dVenc < dFech) {
        deslocamentoMes += 1;
    }

    const alvo = new Date(ano, mes + deslocamentoMes + indiceParcelaZeroBased, 1);
    const ultimoDiaMesAlvo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
    const diaFinal = Math.min(dVenc, ultimoDiaMesAlvo);

    const y = alvo.getFullYear();
    const m = String(alvo.getMonth() + 1).padStart(2, '0');
    const d = String(diaFinal).padStart(2, '0');

    return {
        dataVencimento: `${y}-${m}-${d}`,
        competenciaFatura: `${m}/${y}`,
        virouFatura
    };
}

/**
- Abre uma transação usando Promise sobre o pool existente (db.beginTransaction).
 */
function iniciarTransacaoAsync() {
    return new Promise((resolve, reject) => {
        db.beginTransaction((err, conn) => {
            if (err) return reject(err);
            resolve(conn);
        });
    });
}

// 1. Fechar Lote de Solicitações Compradas no Cartão (Fornecedor Cadastrado + Parcelas por OC + Travas 2 e 5)
app.post('/api/solicitacoes-compra/fechar-lote', permitirApenas(['admin', 'coordenador']), async (req, res) => {
    const {
        forma_pagamento_id,
        fornecedor_id,
        data_compra,
        observacao_lote,
        itens_lote
    } = req.body;

    if (!forma_pagamento_id || !data_compra || !Array.isArray(itens_lote) || itens_lote.length === 0) {
        return res.status(400).json({ error: 'Selecione o cartão, a data da compra e ao menos 1 solicitação.' });
    }

    const fpIdNum = Number(forma_pagamento_id);
    const vFornecedorLote = fornecedor_id && fornecedor_id !== '' ? Number(fornecedor_id) : null;
    const ids = itens_lote.map(i => Number(i.solicitacao_id)).filter(n => !isNaN(n) && n > 0);

    if (ids.length === 0) {
        return res.status(400).json({ error: 'Nenhuma solicitação válida informada.' });
    }

    const loteCodigo = `LOTE-${String(data_compra).replace(/-/g, '')}-${Date.now().toString().slice(-4)}`;
    let conn;

    try {
        conn = await iniciarTransacaoAsync();
        const pConn = conn.promise();

        const [rowsFp] = await pConn.query('SELECT * FROM formas_pagamento WHERE id = ?', [fpIdNum]);
        if (!rowsFp || rowsFp.length === 0) {
            await pConn.rollback();
            conn.release();
            return res.status(404).json({ error: 'Cartão / Meio de pagamento não encontrado.' });
        }

        const cartao = rowsFp[0];

        const sqlBuscaSc = `
            SELECT sc.*, 
                   COALESCE(f_lote.nome_fantasia, f.nome_fantasia, 'Fornecedor não vinculado') AS fornecedor_nome_final,
                   COALESCE(?, sc.fornecedor_id) AS fornecedor_id_final,
                   COALESCE(e_sc.nome, e_ch.nome) AS ativo_nome,
                   COALESCE(e_sc.patrimonio, e_ch.patrimonio) AS ativo_patrimonio,
                   CONCAT_WS(' > ', sav.nome, sp.nome, s.nome) AS setor_completo,
                   (SELECT GROUP_CONCAT(CONCAT(sci.quantidade, 'x ', sci.descricao) SEPARATOR ' | ')
                    FROM solicitacoes_compra_itens sci WHERE sci.solicitacao_id = sc.id) AS resumo_itens,
                   (SELECT IFNULL(SUM(sci.quantidade * sci.valor_estimado), 0)
                    FROM solicitacoes_compra_itens sci WHERE sci.solicitacao_id = sc.id) AS valor_estimado_total
            FROM solicitacoes_compra sc
            LEFT JOIN fornecedores f ON sc.fornecedor_id = f.id
            LEFT JOIN fornecedores f_lote ON f_lote.id = ?
            LEFT JOIN chamados c ON sc.chamado_id = c.id
            LEFT JOIN equipamentos e_sc ON sc.equipamento_id = e_sc.id
            LEFT JOIN equipamentos e_ch ON c.equipamento_id = e_ch.id
            LEFT JOIN setores s ON COALESCE(sc.setor_id, c.setor_id, e_sc.setor_id, e_ch.setor_id) = s.id
            LEFT JOIN setores sp ON s.setor_pai_id = sp.id
            LEFT JOIN setores sav ON sp.setor_pai_id = sav.id
            WHERE sc.id IN (?)
        `;

        const [rowsSc] = await pConn.query(sqlBuscaSc, [vFornecedorLote, vFornecedorLote, ids]);
        if (!rowsSc || rowsSc.length === 0) {
            await pConn.rollback();
            conn.release();
            return res.status(400).json({ error: 'Solicitações selecionadas não encontradas.' });
        }

        const parcelasParaInserir = [];

        for (const sc of rowsSc) {
            const itemInformado = itens_lote.find(x => Number(x.solicitacao_id) === Number(sc.id));
            const valorFinalSc = itemInformado && Number(itemInformado.valor_real) > 0
                ? Number(itemInformado.valor_real)
                : (Number(sc.valor_real) || Number(sc.valor_estimado_total) || 0);

            // TRAVA 2: Validação de teto orçamentário por OC dentro do lote (+10% exige 'admin')
            const checkAlcada = validarAlcadaOrcamentaria(
                req.headers['x-usuario-nivel'],
                sc.valor_estimado_total,
                valorFinalSc
            );
            if (!checkAlcada.permitido) {
                await pConn.rollback();
                conn.release();
                return res.status(422).json({ error: `OC #${sc.id}: ${checkAlcada.mensagem}` });
            }

            const parcelasItem = Math.max(1, Number(itemInformado?.parcelas) || 1);
            const statusPagtoInicial = parcelasItem > 1 ? 'Parcelado' : 'Em Aberto';

            const localSetor = sc.setor_completo || (sc.finalidade === 'Estoque' ? 'Almoxarifado / Reposição de Estoque' : 'Hospital Domingos Lourenço');
            const infoAtivo = sc.ativo_nome
                ? ` [Ativo: ${sc.ativo_nome}${sc.ativo_patrimonio ? ` • PAT ${sc.ativo_patrimonio}` : ''}]`
                : '';
            const destinoTexto = `${localSetor}${infoAtivo}`;
            const resumoTexto = sc.resumo_itens || sc.motivo || `OC #${sc.id}`;

            const valorBaseParcela = Math.floor((valorFinalSc / parcelasItem) * 100) / 100;
            const diferencaCentavos = Number((valorFinalSc - valorBaseParcela * parcelasItem).toFixed(2));

            for (let p = 0; p < parcelasItem; p++) {
                const vParc = p === 0 ? Number((valorBaseParcela + diferencaCentavos).toFixed(2)) : valorBaseParcela;
                const { dataVencimento } = calcularCicloParcelaCartao(
                    data_compra,
                    cartao.dia_fechamento,
                    cartao.dia_vencimento,
                    p
                );

                parcelasParaInserir.push([
                    loteCodigo,
                    sc.id,
                    fpIdNum,
                    sc.fornecedor_id_final || null,
                    sc.fornecedor_nome_final,
                    destinoTexto,
                    `OC #${sc.id}: ${resumoTexto.slice(0, 180)}`,
                    data_compra,
                    p + 1,
                    parcelasItem,
                    vParc,
                    dataVencimento,
                    'Aberta'
                ]);
            }

            await pConn.query(
                `UPDATE solicitacoes_compra
                 SET status = 'Comprado',
                     fornecedor_id = COALESCE(?, fornecedor_id),
                     valor_real = ?,
                     forma_pagamento_id = ?,
                     parcelas = ?,
                     lote_compra_codigo = ?,
                     data_compra = ?,
                     status_pagamento_compra = ?,
                     observacao_financeiro = COALESCE(NULLIF(?, ''), observacao_financeiro)
                 WHERE id = ?`,
                [
                    vFornecedorLote,
                    valorFinalSc,
                    fpIdNum,
                    parcelasItem,
                    loteCodigo,
                    data_compra,
                    statusPagtoInicial,
                    observacao_lote || '',
                    sc.id
                ]
            );

            if (sc.chamado_id) {
                const cicloPrimeira = calcularCicloParcelaCartao(data_compra, cartao.dia_fechamento, cartao.dia_vencimento, 0);
                const msgOs = `💳 [COMPRA EFETUADA EM LOTE] OC #${sc.id} (${sc.fornecedor_nome_final}) fechada no ${cartao.nome} em ${parcelasItem}x (1ª fatura ${cicloPrimeira.competenciaFatura}) — Lote ${loteCodigo}.`;
                await pConn.query(
                    `INSERT INTO chamados_historico (chamado_id, tecnico_nome, texto_historico, status_momento, data_registro)
                     VALUES (?, 'Compras / Financeiro', ?, 'Em Atendimento', NOW())`,
                    [sc.chamado_id, msgOs]
                );
            }
        }

        await pConn.query(
            `INSERT INTO cartao_parcelas
             (lote_compra_codigo, solicitacao_compra_id, forma_pagamento_id, fornecedor_id, fornecedor_nome, setor_destino, descricao_resumo, data_compra, numero_parcela, total_parcelas, valor_parcela, data_vencimento, status_fatura)
             VALUES ?`,
            [parcelasParaInserir]
        );

        await pConn.commit();
        conn.release();

        const primeiroCiclo = calcularCicloParcelaCartao(data_compra, cartao.dia_fechamento, cartao.dia_vencimento, 0);
        return res.status(201).json({
            success: true,
            lote_codigo: loteCodigo,
            primeira_fatura: primeiroCiclo.competenciaFatura,
            primeiro_vencimento: primeiroCiclo.dataVencimento,
            message: `Lote ${loteCodigo} fechado com ${rowsSc.length} solicitação(ões) — 1ª parcela na fatura ${primeiroCiclo.competenciaFatura}! 💳✅`
        });
    } catch (err) {
        if (conn) {
            try { await conn.promise().rollback(); } catch {}
            conn.release();
        }
        return res.status(500).json({ error: err.message });
    }
});

// 2. Relatório de Lotes Fechados & Cronograma de Parcelas do Cartão
app.get('/api/fiscal/lotes-cartao', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { forma_pagamento_id, data_inicio, data_fim } = req.query;

    let where = 'WHERE 1=1';
    const params = [];

    if (forma_pagamento_id && forma_pagamento_id !== 'todos') {
        where += ' AND cp.forma_pagamento_id = ?';
        params.push(Number(forma_pagamento_id));
    }
    if (data_inicio && data_fim) {
        where += ' AND cp.data_vencimento BETWEEN ? AND ?';
        params.push(data_inicio, data_fim);
    }

    const sql = `
        SELECT 
            cp.*,
            DATE_FORMAT(cp.data_vencimento, '%m/%Y') AS competencia_fatura,
            COALESCE(f.nome_fantasia, cp.fornecedor_nome, 'Fornecedor não vinculado') AS fornecedor_nome_resolvido,
            COALESCE(
                NULLIF(CONCAT_WS(' > ', sav.nome, sp.nome, s.nome), ''),
                cp.setor_destino,
                'Almoxarifado / Geral'
            ) AS setor_destino_resolvido,
            COALESCE(e_sc.nome, e_ch.nome) AS ativo_nome,
            COALESCE(e_sc.patrimonio, e_ch.patrimonio) AS ativo_patrimonio,
            fp.nome AS cartao_nome,
            fp.ultimos_digitos,
            fp.dia_fechamento,
            fp.dia_vencimento,
            sc.chamado_id,
            sc.finalidade,
            sc.parcelas AS sc_parcelas,
            sc.status_pagamento_compra,
            sc.data_liquidacao,
            sc.nota_fiscal_numero,
            sc.motivo AS sc_motivo,
            sc.valor_real AS sc_valor_total,
            (SELECT COUNT(*) FROM cartao_parcelas cp2 WHERE cp2.solicitacao_compra_id = cp.solicitacao_compra_id AND cp2.status_fatura = 'Paga') AS parcelas_pagas_sc,
            (SELECT COUNT(*) FROM cartao_parcelas cp3 WHERE cp3.solicitacao_compra_id = cp.solicitacao_compra_id) AS parcelas_totais_sc
        FROM cartao_parcelas cp
        JOIN formas_pagamento fp ON cp.forma_pagamento_id = fp.id
        LEFT JOIN fornecedores f ON cp.fornecedor_id = f.id
        LEFT JOIN solicitacoes_compra sc ON cp.solicitacao_compra_id = sc.id
        LEFT JOIN chamados c ON sc.chamado_id = c.id
        LEFT JOIN equipamentos e_sc ON sc.equipamento_id = e_sc.id
        LEFT JOIN equipamentos e_ch ON c.equipamento_id = e_ch.id
        LEFT JOIN setores s ON COALESCE(sc.setor_id, c.setor_id, e_sc.setor_id, e_ch.setor_id) = s.id
        LEFT JOIN setores sp ON s.setor_pai_id = sp.id
        LEFT JOIN setores sav ON sp.setor_pai_id = sav.id
        ${where}
        ORDER BY cp.data_vencimento ASC, cp.lote_compra_codigo DESC, cp.solicitacao_compra_id ASC, cp.numero_parcela ASC
    `;

    db.query(sql, params, (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows || []);
    });
});

// 3. Liquidar / Estornar Parcela, Solicitação Inteira ou Lote Completo (COM TRAVA 3: COMPROVANTE, ENCARGOS E CONCILIAÇÃO)
app.patch('/api/fiscal/lotes-cartao/liquidar', permitirApenas(['admin', 'coordenador']), uploadDocumento.single('comprovante_fatura'), async (req, res) => {
    const { tipo_acao, id_alvo, novo_status, encargos_ajuste, observacao_conciliacao } = req.body;

    if (!['parcela', 'solicitacao', 'lote'].includes(tipo_acao) || !id_alvo || !['Paga', 'Aberta'].includes(novo_status)) {
        return res.status(400).json({ error: 'Parâmetros inválidos para liquidação.' });
    }

    const colunaFiltro = tipo_acao === 'parcela'
        ? 'id'
        : tipo_acao === 'solicitacao'
        ? 'solicitacao_compra_id'
        : 'lote_compra_codigo';

    const dataPagto = novo_status === 'Paga' ? new Date().toISOString().split('T')[0] : null;
    const urlComprovante = req.file ? `/uploads/${req.file.filename}` : null;
    const vEncargos = novo_status === 'Paga' && encargos_ajuste !== undefined && encargos_ajuste !== ''
        ? Number(String(encargos_ajuste).replace(',', '.'))
        : 0;
    const vObs = novo_status === 'Paga' && observacao_conciliacao ? String(observacao_conciliacao).trim() : null;

    let conn;

    try {
        conn = await iniciarTransacaoAsync();
        const pConn = conn.promise();

        if (novo_status === 'Paga') {
            await pConn.query(
                `UPDATE cartao_parcelas 
                 SET status_fatura = 'Paga', 
                     data_pagamento = ?,
                     observacao_conciliacao = COALESCE(?, observacao_conciliacao),
                     url_comprovante_fatura = COALESCE(?, url_comprovante_fatura)
                 WHERE ${colunaFiltro} = ?`,
                [dataPagto, vObs, urlComprovante, id_alvo]
            );

            if (vEncargos !== 0) {
                await pConn.query(
                    `UPDATE cartao_parcelas 
                     SET encargos_ajuste = ?
                     WHERE ${colunaFiltro} = ?
                     ORDER BY data_vencimento ASC, id ASC
                     LIMIT 1`,
                    [vEncargos, id_alvo]
                );
            }
        } else {
            await pConn.query(
                `UPDATE cartao_parcelas 
                 SET status_fatura = 'Aberta', 
                     data_pagamento = NULL,
                     encargos_ajuste = 0
                 WHERE ${colunaFiltro} = ?`,
                [id_alvo]
            );
        }

        await pConn.query(
            `UPDATE solicitacoes_compra sc
             SET 
                 sc.status_pagamento_compra = CASE
                     WHEN (SELECT COUNT(*) FROM cartao_parcelas cp WHERE cp.solicitacao_compra_id = sc.id AND cp.status_fatura != 'Paga') = 0 THEN 'Liquidado'
                     WHEN sc.parcelas > 1 THEN 'Parcelado'
                     ELSE 'Em Aberto'
                 END,
                 sc.data_liquidacao = CASE
                     WHEN (SELECT COUNT(*) FROM cartao_parcelas cp WHERE cp.solicitacao_compra_id = sc.id AND cp.status_fatura != 'Paga') = 0 THEN CURDATE()
                     ELSE NULL
                 END
             WHERE sc.id IN (
                 SELECT DISTINCT solicitacao_compra_id FROM cartao_parcelas WHERE ${colunaFiltro} = ?
             )`,
            [id_alvo]
        );

        await pConn.commit();
        conn.release();

        return res.json({
            success: true,
            message: novo_status === 'Paga'
                ? 'Liquidação e conciliação de fatura registradas com sucesso! 💳✅'
                : 'Baixa estornada para Em Aberto.'
        });
    } catch (err) {
        if (conn) {
            try { await conn.promise().rollback(); } catch {}
            conn.release();
        }
        return res.status(500).json({ error: err.message });
    }
});

// 4. Planilha Financeira Unificada por Vencimento (Boletos de NF + Parcelas de Cartão)
app.get('/api/fiscal/extrato-pagamento', permitirApenas(['admin', 'coordenador']), (req, res) => {
    const { data_inicio, data_fim, forma_pagamento_id, tipo_pagamento } = req.query;

    const filtrosBoleto = [];
    const paramsBoleto = [];
    const filtrosCartao = [];
    const paramsCartao = [];

    if (data_inicio && data_fim) {
        filtrosBoleto.push('b.data_vencimento BETWEEN ? AND ?');
        paramsBoleto.push(data_inicio, data_fim);

        filtrosCartao.push('cp.data_vencimento BETWEEN ? AND ?');
        paramsCartao.push(data_inicio, data_fim);
    }

    if (forma_pagamento_id && forma_pagamento_id !== 'todos') {
        filtrosBoleto.push('COALESCE(b.forma_pagamento_id, nf.forma_pagamento_id) = ?');
        paramsBoleto.push(Number(forma_pagamento_id));

        filtrosCartao.push('cp.forma_pagamento_id = ?');
        paramsCartao.push(Number(forma_pagamento_id));
    }

    if (tipo_pagamento && tipo_pagamento !== 'todos') {
        filtrosBoleto.push('fp.tipo = ?');
        paramsBoleto.push(tipo_pagamento);

        filtrosCartao.push('fp.tipo = ?');
        paramsCartao.push(tipo_pagamento);
    }

    const whereBoleto = filtrosBoleto.length ? `WHERE ${filtrosBoleto.join(' AND ')}` : '';
    const whereCartao = filtrosCartao.length ? `WHERE ${filtrosCartao.join(' AND ')}` : '';

    const sql = `
        SELECT * FROM (
            SELECT
                CONVERT('boleto' USING utf8mb4) COLLATE utf8mb4_unicode_ci AS origem,
                b.id AS registro_id,
                b.data_vencimento AS data_evento,
                CONVERT(DATE_FORMAT(b.data_vencimento, '%m/%Y') USING utf8mb4) COLLATE utf8mb4_unicode_ci AS competencia_fatura,
                nf.data_emissao AS data_compra,
                CONVERT(CONCAT('NF #', nf.numero_nf) USING utf8mb4) COLLATE utf8mb4_unicode_ci AS documento,
                nf.id AS nota_fiscal_id,
                nf.solicitacao_compra_id AS ordem_compra_id,
                nf.chamado_id,
                CONVERT(COALESCE(nf.lote_compra_codigo, '') USING utf8mb4) COLLATE utf8mb4_unicode_ci AS lote_compra_codigo,
                COALESCE(fp.id, nf.forma_pagamento_id) AS forma_pagamento_id,
                CONVERT(COALESCE(fp.nome, 'Boleto / Não definido') USING utf8mb4) COLLATE utf8mb4_unicode_ci AS forma_pagamento_nome,
                CONVERT(COALESCE(fp.tipo, 'Boleto') USING utf8mb4) COLLATE utf8mb4_unicode_ci AS forma_pagamento_tipo,
                CONVERT(COALESCE(fp.ultimos_digitos, '') USING utf8mb4) COLLATE utf8mb4_unicode_ci AS ultimos_digitos,
                fp.dia_fechamento,
                fp.dia_vencimento,
                CONVERT(COALESCE(f.nome_fantasia, '') USING utf8mb4) COLLATE utf8mb4_unicode_ci AS fornecedor_nome,
                CONVERT(COALESCE(s.nome, 'Geral') USING utf8mb4) COLLATE utf8mb4_unicode_ci AS setor_nome,
                CONVERT(COALESCE(e.nome, '') USING utf8mb4) COLLATE utf8mb4_unicode_ci AS equipamento_nome,
                CONVERT(COALESCE(b.parcela, '1/1') USING utf8mb4) COLLATE utf8mb4_unicode_ci AS parcela_texto,
                1 AS numero_parcela,
                nf.parcelas AS total_parcelas,
                b.valor_boleto AS valor,
                CONVERT(CASE WHEN b.status_pagamento = 'Pago' THEN 'Paga' ELSE 'Aberta' END USING utf8mb4) COLLATE utf8mb4_unicode_ci AS status_titulo,
                b.data_pagamento,
                CONVERT(COALESCE(nf.descricao, '') USING utf8mb4) COLLATE utf8mb4_unicode_ci AS detalhes
            FROM boletos b
            JOIN notas_fiscais nf ON b.nota_fiscal_id = nf.id
            LEFT JOIN fornecedores f ON nf.fornecedor_id = f.id
            LEFT JOIN formas_pagamento fp ON COALESCE(b.forma_pagamento_id, nf.forma_pagamento_id) = fp.id
            LEFT JOIN setores s ON nf.setor_id = s.id
            LEFT JOIN equipamentos e ON nf.equipamento_id = e.id
            ${whereBoleto}

            UNION ALL

            SELECT
                CONVERT('parcela_cartao' USING utf8mb4) COLLATE utf8mb4_unicode_ci AS origem,
                cp.id AS registro_id,
                cp.data_vencimento AS data_evento,
                CONVERT(DATE_FORMAT(cp.data_vencimento, '%m/%Y') USING utf8mb4) COLLATE utf8mb4_unicode_ci AS competencia_fatura,
                cp.data_compra AS data_compra,
                CONVERT(
                    COALESCE(
                        IF(sc.nota_fiscal_numero IS NOT NULL AND sc.nota_fiscal_numero != '', CONCAT('NF #', sc.nota_fiscal_numero), NULL),
                        CONCAT('OC #', sc.id)
                    ) USING utf8mb4
                ) COLLATE utf8mb4_unicode_ci AS documento,
                sc.nota_fiscal_id,
                sc.id AS ordem_compra_id,
                sc.chamado_id,
                CONVERT(COALESCE(cp.lote_compra_codigo, '') USING utf8mb4) COLLATE utf8mb4_unicode_ci AS lote_compra_codigo,
                fp.id AS forma_pagamento_id,
                CONVERT(COALESCE(fp.nome, '') USING utf8mb4) COLLATE utf8mb4_unicode_ci AS forma_pagamento_nome,
                CONVERT(COALESCE(fp.tipo, '') USING utf8mb4) COLLATE utf8mb4_unicode_ci AS forma_pagamento_tipo,
                CONVERT(COALESCE(fp.ultimos_digitos, '') USING utf8mb4) COLLATE utf8mb4_unicode_ci AS ultimos_digitos,
                fp.dia_fechamento,
                fp.dia_vencimento,
                CONVERT(COALESCE(f.nome_fantasia, cp.fornecedor_nome, 'Fornecedor não vinculado') USING utf8mb4) COLLATE utf8mb4_unicode_ci AS fornecedor_nome,
                CONVERT(
                    COALESCE(
                        NULLIF(CONCAT_WS(' > ', sav.nome, sp.nome, s.nome), ''),
                        cp.setor_destino,
                        'Almoxarifado / Geral'
                    ) USING utf8mb4
                ) COLLATE utf8mb4_unicode_ci AS setor_nome,
                CONVERT(COALESCE(e_sc.nome, e_ch.nome, '') USING utf8mb4) COLLATE utf8mb4_unicode_ci AS equipamento_nome,
                CONVERT(CONCAT(cp.numero_parcela, '/', cp.total_parcelas) USING utf8mb4) COLLATE utf8mb4_unicode_ci AS parcela_texto,
                cp.numero_parcela,
                cp.total_parcelas,
                (cp.valor_parcela + COALESCE(cp.encargos_ajuste, 0)) AS valor,
                CONVERT(CASE WHEN cp.status_fatura = 'Paga' THEN 'Paga' ELSE 'Aberta' END USING utf8mb4) COLLATE utf8mb4_unicode_ci AS status_titulo,
                cp.data_pagamento,
                CONVERT(COALESCE(cp.descricao_resumo, '') USING utf8mb4) COLLATE utf8mb4_unicode_ci AS detalhes
            FROM cartao_parcelas cp
            JOIN formas_pagamento fp ON cp.forma_pagamento_id = fp.id
            LEFT JOIN solicitacoes_compra sc ON cp.solicitacao_compra_id = sc.id
            LEFT JOIN fornecedores f ON COALESCE(cp.fornecedor_id, sc.fornecedor_id) = f.id
            LEFT JOIN chamados c ON sc.chamado_id = c.id
            LEFT JOIN equipamentos e_sc ON sc.equipamento_id = e_sc.id
            LEFT JOIN equipamentos e_ch ON c.equipamento_id = e_ch.id
            LEFT JOIN setores s ON COALESCE(sc.setor_id, c.setor_id, e_sc.setor_id, e_ch.setor_id) = s.id
            LEFT JOIN setores sp ON s.setor_pai_id = sp.id
            LEFT JOIN setores sav ON sp.setor_pai_id = sav.id
            ${whereCartao}
        ) AS consolidado
        ORDER BY data_evento ASC, documento ASC
    `;

    db.query(sql, [...paramsBoleto, ...paramsCartao], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows || []);
    });
});

// =========================================================================
// 📊 RELATÓRIO GERENCIAL FISCAL & COMPRAS COMPLETO (TELA + EXCEL)
// =========================================================================
function montarDadosRelatorioFiscal(queryParams) {
    return new Promise((resolve, reject) => {
        const {
            data_inicio,
            data_fim,
            status_fiscal,
            setor_id,
            fornecedor_id,
            forma_pagamento_id,
            tipo_pagamento
        } = queryParams;

        const hoje = new Date().toISOString().split('T')[0];
        const trintaDiasAtras = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        const inicio = data_inicio || trintaDiasAtras;
        const fim = data_fim || hoje;

        const where = ['DATE(nf.data_emissao) BETWEEN ? AND ?'];
        const params = [inicio, fim];

        if (status_fiscal && status_fiscal !== 'todos') {
            if (status_fiscal === 'fechadas') {
                where.push("nf.status IN ('Paga', 'Cobertura Cartão')");
            } else if (status_fiscal === 'pendentes') {
                where.push("nf.status = 'Pendente'");
            } else if (status_fiscal === 'atrasadas') {
                where.push("EXISTS (SELECT 1 FROM boletos b_at WHERE b_at.nota_fiscal_id = nf.id AND b_at.status_pagamento != 'Pago' AND b_at.data_vencimento < CURDATE())");
            } else {
                where.push('nf.status = ?');
                params.push(status_fiscal);
            }
        }

        if (setor_id && setor_id !== 'todos') {
            where.push('COALESCE(nf.setor_id, sc.setor_id) = ?');
            params.push(Number(setor_id));
        }

        if (fornecedor_id && fornecedor_id !== 'todos') {
            where.push('nf.fornecedor_id = ?');
            params.push(Number(fornecedor_id));
        }

        if (forma_pagamento_id && forma_pagamento_id !== 'todos') {
            where.push('nf.forma_pagamento_id = ?');
            params.push(Number(forma_pagamento_id));
        }

        if (tipo_pagamento && tipo_pagamento !== 'todos') {
            where.push('fp.tipo = ?');
            params.push(tipo_pagamento);
        }

        const sql = `
            SELECT
                nf.id,
                nf.numero_nf,
                nf.serie,
                nf.chave_acesso,
                nf.data_emissao,
                nf.data_recebimento,
                nf.valor_total,
                nf.status,
                nf.parcelas,
                nf.lote_compra_codigo,
                nf.descricao,
                f.id AS fornecedor_id,
                COALESCE(f.nome_fantasia, f.razao_social, 'Não informado') AS fornecedor_nome,
                COALESCE(fp.nome, 'Não definido') AS forma_pagamento_nome,
                COALESCE(fp.tipo, 'Não definido') AS forma_pagamento_tipo,
                fp.ultimos_digitos,
                COALESCE(
                    NULLIF(CONCAT_WS(' > ', sav.nome, sp.nome, s.nome), ''),
                    s_sc.nome,
                    'Geral / Almoxarifado'
                ) AS setor_completo,
                COALESCE(e.nome, e_sc.nome) AS equipamento_nome,
                COALESCE(e.patrimonio, e_sc.patrimonio) AS equipamento_patrimonio,
                COALESCE(nf.solicitacao_compra_id, sc.id) AS oc_principal_id,
                (SELECT GROUP_CONCAT(DISTINCT nfs.solicitacao_compra_id ORDER BY nfs.solicitacao_compra_id SEPARATOR ',')
                 FROM notas_fiscais_solicitacoes nfs WHERE nfs.nota_fiscal_id = nf.id) AS ocs_vinculadas,
                COALESCE(nf.chamado_id, sc.chamado_id) AS os_vinculada_id,
                COALESCE(oe_nf.codigo_orcamento, oe.codigo_orcamento) AS codigo_orcamento,
                sc.data_solicitacao,
                COALESCE(
                    (SELECT SUM(sci.quantidade * sci.valor_estimado)
                     FROM solicitacoes_compra_itens sci
                     WHERE sci.solicitacao_id = COALESCE(nf.solicitacao_compra_id, sc.id)),
                    0
                ) AS valor_estimado_oc,
                COALESCE(
                    (SELECT MAX(b.data_pagamento) FROM boletos b WHERE b.nota_fiscal_id = nf.id AND b.status_pagamento = 'Pago'),
                    (SELECT MAX(cp.data_pagamento) FROM cartao_parcelas cp WHERE cp.solicitacao_compra_id = COALESCE(nf.solicitacao_compra_id, sc.id) AND cp.status_fatura = 'Paga'),
                    sc.data_liquidacao
                ) AS data_quitacao,
                (SELECT COUNT(*) FROM boletos b WHERE b.nota_fiscal_id = nf.id) AS total_boletos,
                (SELECT COUNT(*) FROM boletos b WHERE b.nota_fiscal_id = nf.id AND b.status_pagamento = 'Pago') AS boletos_pagos,
                (SELECT COUNT(*) FROM boletos b WHERE b.nota_fiscal_id = nf.id AND b.status_pagamento != 'Pago' AND b.data_vencimento < CURDATE()) AS boletos_atrasados
            FROM notas_fiscais nf
            LEFT JOIN fornecedores f ON nf.fornecedor_id = f.id
            LEFT JOIN formas_pagamento fp ON nf.forma_pagamento_id = fp.id
            LEFT JOIN solicitacoes_compra sc ON COALESCE(nf.solicitacao_compra_id, (SELECT id FROM solicitacoes_compra WHERE nota_fiscal_id = nf.id LIMIT 1)) = sc.id
            LEFT JOIN setores s ON COALESCE(nf.setor_id, sc.setor_id) = s.id
            LEFT JOIN setores sp ON s.setor_pai_id = sp.id
            LEFT JOIN setores sav ON sp.setor_pai_id = sav.id
            LEFT JOIN setores s_sc ON sc.setor_id = s_sc.id
            LEFT JOIN equipamentos e ON nf.equipamento_id = e.id
            LEFT JOIN equipamentos e_sc ON sc.equipamento_id = e_sc.id
            LEFT JOIN orcamentos_externos oe_nf ON nf.orcamento_externo_id = oe_nf.id
            LEFT JOIN orcamentos_externos oe ON sc.orcamento_externo_id = oe.id
            WHERE ${where.join(' AND ')}
            ORDER BY nf.data_emissao DESC, nf.id DESC
        `;

        db.query(sql, params, (err, rows) => {
            if (err) return reject(err);

            const registros = (rows || []).map(r => {
                const valorReal = Number(r.valor_total || 0);
                const valorEstimado = Number(r.valor_estimado_oc || 0);
                const saving = valorEstimado > 0 ? Number((valorEstimado - valorReal).toFixed(2)) : 0;

                let diasCompraNf = null;
                if (r.data_solicitacao && r.data_emissao) {
                    const d1 = new Date(String(r.data_solicitacao).slice(0, 10) + 'T12:00:00');
                    const d2 = new Date(String(r.data_emissao).slice(0, 10) + 'T12:00:00');
                    const diff = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
                    if (!isNaN(diff) && diff >= 0) diasCompraNf = diff;
                }

                let diasLiquidacao = null;
                if (r.data_emissao && r.data_quitacao) {
                    const d1 = new Date(String(r.data_emissao).slice(0, 10) + 'T12:00:00');
                    const d2 = new Date(String(r.data_quitacao).slice(0, 10) + 'T12:00:00');
                    const diff = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
                    if (!isNaN(diff)) diasLiquidacao = diff;
                }

                return {
                    ...r,
                    valor_total: valorReal,
                    valor_estimado_oc: valorEstimado,
                    saving,
                    dias_compra_nf: diasCompraNf,
                    dias_liquidacao: diasLiquidacao
                };
            });

            // KPIs Consolidados
            const totalGeral = registros.reduce((acc, x) => acc + x.valor_total, 0);
            const totalFechadas = registros
                .filter(x => x.status === 'Paga' || x.status === 'Cobertura Cartão')
                .reduce((acc, x) => acc + x.valor_total, 0);
            const totalPendentes = registros
                .filter(x => x.status === 'Pendente')
                .reduce((acc, x) => acc + x.valor_total, 0);
            const qtdFechadas = registros.filter(x => x.status === 'Paga' || x.status === 'Cobertura Cartão').length;
            const qtdPendentes = registros.filter(x => x.status === 'Pendente').length;
            const savingTotal = registros.reduce((acc, x) => acc + x.saving, 0);

            const arrDiasCompra = registros.map(x => x.dias_compra_nf).filter(v => v !== null);
            const tempoMedioCompraDias = arrDiasCompra.length
                ? Number((arrDiasCompra.reduce((a, b) => a + b, 0) / arrDiasCompra.length).toFixed(1))
                : null;

            const arrDiasLiq = registros.map(x => x.dias_liquidacao).filter(v => v !== null);
            const tempoMedioLiquidacaoDias = arrDiasLiq.length
                ? Number((arrDiasLiq.reduce((a, b) => a + b, 0) / arrDiasLiq.length).toFixed(1))
                : null;

            // Agrupamento por Setor
            const mapaSetor = new Map();
            registros.forEach(r => {
                const chave = r.setor_completo || 'Geral / Almoxarifado';
                if (!mapaSetor.has(chave)) {
                    mapaSetor.set(chave, { setor: chave, qtd_notas: 0, valor_fechado: 0, valor_pendente: 0, valor_total: 0 });
                }
                const item = mapaSetor.get(chave);
                item.qtd_notas += 1;
                item.valor_total += r.valor_total;
                if (r.status === 'Paga' || r.status === 'Cobertura Cartão') item.valor_fechado += r.valor_total;
                else if (r.status === 'Pendente') item.valor_pendente += r.valor_total;
            });

            // Agrupamento por Meio de Pagamento / Moeda
            const mapaMoeda = new Map();
            registros.forEach(r => {
                const nomeMoeda = r.ultimos_digitos
                    ? `${r.forma_pagamento_nome} (Final ${r.ultimos_digitos})`
                    : r.forma_pagamento_nome;
                const chave = `${r.forma_pagamento_tipo}::${nomeMoeda}`;
                if (!mapaMoeda.has(chave)) {
                    mapaMoeda.set(chave, {
                        modalidade: r.forma_pagamento_tipo,
                        meio_pagamento: nomeMoeda,
                        qtd_notas: 0,
                        valor_total: 0
                    });
                }
                const item = mapaMoeda.get(chave);
                item.qtd_notas += 1;
                item.valor_total += r.valor_total;
            });

            // Agrupamento por Fornecedor
            const mapaFornecedor = new Map();
            registros.forEach(r => {
                const chave = r.fornecedor_nome;
                if (!mapaFornecedor.has(chave)) {
                    mapaFornecedor.set(chave, { fornecedor: chave, qtd_notas: 0, valor_total: 0 });
                }
                const item = mapaFornecedor.get(chave);
                item.qtd_notas += 1;
                item.valor_total += r.valor_total;
            });

            resolve({
                periodo: { inicio, fim },
                resumo: {
                    total_notas: registros.length,
                    qtd_fechadas: qtdFechadas,
                    qtd_pendentes: qtdPendentes,
                    valor_total: totalGeral,
                    valor_fechado: totalFechadas,
                    valor_pendente: totalPendentes,
                    saving_total: savingTotal,
                    tempo_medio_compra_dias: tempoMedioCompraDias,
                    tempo_medio_liquidacao_dias: tempoMedioLiquidacaoDias
                },
                por_setor: Array.from(mapaSetor.values()).sort((a, b) => b.valor_total - a.valor_total),
                por_moeda: Array.from(mapaMoeda.values()).sort((a, b) => b.valor_total - a.valor_total),
                por_fornecedor: Array.from(mapaFornecedor.values()).sort((a, b) => b.valor_total - a.valor_total),
                notas: registros
            });
        });
    });
}

// 1. JSON para a tela de Relatório Fiscal Completo
app.get('/api/relatorios/fiscal-completo', permitirApenas(['admin', 'coordenador']), async (req, res) => {
    try {
        const dados = await montarDadosRelatorioFiscal(req.query);
        res.json(dados);
    } catch (err) {
        console.error('❌ Erro no relatório fiscal completo:', err.message);
        res.status(500).json({ error: err.message });
    }
});

// 2. Exportação Excel (.XLSX) Multi-Abas do Relatório Fiscal Completo
app.get('/api/relatorios/exportar/fiscal-completo', permitirApenas(['admin', 'coordenador']), async (req, res) => {
    try {
        const dados = await montarDadosRelatorioFiscal(req.query);
        const workbook = new ExcelJS.Workbook();
        workbook.creator = 'SEC-H Engenharia Clínica & Manutenção';

        const estilizarHeader = (ws, argb = 'FF0F172A') => {
            ws.getRow(1).eachCell(cell => {
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } };
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
            });
        };

        // ABA 1: DETALHAMENTO DE NOTAS FISCAIS
        const wsNotas = workbook.addWorksheet('Notas & Rastreabilidade');
        wsNotas.columns = [
            { header: 'Nº NF', key: 'numero_nf', width: 14 },
            { header: 'Status', key: 'status', width: 18 },
            { header: 'Emissão', key: 'data_emissao', width: 14 },
            { header: 'Quitação', key: 'data_quitacao', width: 14 },
            { header: 'Lead Time OC→NF (d)', key: 'dias_compra_nf', width: 18 },
            { header: 'Prazo Pagto NF→Baixa (d)', key: 'dias_liquidacao', width: 22 },
            { header: 'Fornecedor', key: 'fornecedor_nome', width: 30 },
            { header: 'Setor / Centro de Custo', key: 'setor_completo', width: 32 },
            { header: 'Ativo / Patrimônio', key: 'ativo', width: 28 },
            { header: 'OC / OS / Lote', key: 'rastreio', width: 26 },
            { header: 'Modalidade (Moeda)', key: 'forma_pagamento_tipo', width: 18 },
            { header: 'Meio de Pagamento', key: 'meio', width: 26 },
            { header: 'Parcelas', key: 'parcelas', width: 10 },
            { header: 'Valor Estimado OC (R$)', key: 'valor_estimado_oc', width: 20 },
            { header: 'Valor NF (R$)', key: 'valor_total', width: 18 },
            { header: 'Saving (R$)', key: 'saving', width: 16 }
        ];
        estilizarHeader(wsNotas, 'FF0F172A');

        dados.notas.forEach(n => {
            const rastreioParts = [];
            if (n.ocs_vinculadas || n.oc_principal_id) rastreioParts.push(`OC #${n.ocs_vinculadas || n.oc_principal_id}`);
            if (n.os_vinculada_id) rastreioParts.push(`OS #${n.os_vinculada_id}`);
            if (n.lote_compra_codigo) rastreioParts.push(n.lote_compra_codigo);

            const row = wsNotas.addRow({
                numero_nf: n.numero_nf,
                status: n.status,
                data_emissao: n.data_emissao ? new Date(n.data_emissao).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '',
                data_quitacao: n.data_quitacao ? new Date(n.data_quitacao).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : 'Em Aberto',
                dias_compra_nf: n.dias_compra_nf !== null ? n.dias_compra_nf : '---',
                dias_liquidacao: n.dias_liquidacao !== null ? n.dias_liquidacao : '---',
                fornecedor_nome: n.fornecedor_nome,
                setor_completo: n.setor_completo,
                ativo: n.equipamento_nome ? `${n.equipamento_nome} (${n.equipamento_patrimonio || 'S/P'})` : '---',
                rastreio: rastreioParts.join(' | ') || 'Avulsa',
                forma_pagamento_tipo: n.forma_pagamento_tipo,
                meio: n.ultimos_digitos ? `${n.forma_pagamento_nome} (${n.ultimos_digitos})` : n.forma_pagamento_nome,
                parcelas: `${n.parcelas || 1}x`,
                valor_estimado_oc: n.valor_estimado_oc,
                valor_total: n.valor_total,
                saving: n.saving
            });
            ['valor_estimado_oc', 'valor_total', 'saving'].forEach(col => {
                row.getCell(col).numFmt = 'R$ #,##0.00';
            });
        });

        // ABA 2: RATEIO POR SETOR
        const wsSetor = workbook.addWorksheet('Por Setor');
        wsSetor.columns = [
            { header: 'Setor / Centro de Custo', key: 'setor', width: 40 },
            { header: 'Qtd Notas', key: 'qtd_notas', width: 14 },
            { header: 'Valor Fechado/Pago (R$)', key: 'valor_fechado', width: 22 },
            { header: 'Valor Pendente (R$)', key: 'valor_pendente', width: 22 },
            { header: 'Total Acumulado (R$)', key: 'valor_total', width: 22 }
        ];
        estilizarHeader(wsSetor, 'FF1D4ED8');
        dados.por_setor.forEach(s => {
            const row = wsSetor.addRow(s);
            ['valor_fechado', 'valor_pendente', 'valor_total'].forEach(c => { row.getCell(c).numFmt = 'R$ #,##0.00'; });
        });

        // ABA 3: POR MEIO DE PAGAMENTO / MOEDA
        const wsMoeda = workbook.addWorksheet('Por Meio de Pagamento');
        wsMoeda.columns = [
            { header: 'Modalidade (Moeda)', key: 'modalidade', width: 24 },
            { header: 'Cartão / Conta / Meio', key: 'meio_pagamento', width: 34 },
            { header: 'Qtd Notas', key: 'qtd_notas', width: 14 },
            { header: 'Volume Total (R$)', key: 'valor_total', width: 22 }
        ];
        estilizarHeader(wsMoeda, 'FF059669');
        dados.por_moeda.forEach(m => {
            const row = wsMoeda.addRow(m);
            row.getCell('valor_total').numFmt = 'R$ #,##0.00';
        });

        // ABA 4: POR FORNECEDOR
        const wsForn = workbook.addWorksheet('Por Fornecedor');
        wsForn.columns = [
            { header: 'Fornecedor', key: 'fornecedor', width: 40 },
            { header: 'Qtd Notas', key: 'qtd_notas', width: 14 },
            { header: 'Volume Faturado (R$)', key: 'valor_total', width: 22 }
        ];
        estilizarHeader(wsForn, 'FF4338CA');
        dados.por_fornecedor.forEach(f => {
            const row = wsForn.addRow(f);
            row.getCell('valor_total').numFmt = 'R$ #,##0.00';
        });

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename=relatorio_fiscal_completo_${dados.periodo.inicio}_a_${dados.periodo.fim}.xlsx`);
        await workbook.xlsx.write(res);
        res.end();
    } catch (err) {
        console.error('❌ Erro ao exportar relatório fiscal XLSX:', err.message);
        res.status(500).json({ error: err.message });
    }
});

const PORT = 3000;
app.listen(PORT, () => console.log(`🚀 SEC-H rodando na porta ${PORT}`));