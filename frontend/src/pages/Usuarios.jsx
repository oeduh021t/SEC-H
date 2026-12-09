import { useEffect, useState } from 'react';

const Usuarios = () => {
    const [usuarios, setUsuarios] = useState([]);
    const [loading, setLoading] = useState(true);
    const [modal, setModal] = useState({ aberto: false, modo: 'novo', dados: {} });
    const [mostrarSenha, setMostrarSenha] = useState(false);

    // Filtros e Paginação
    const [busca, setBusca] = useState('');
    const [filtroNivel, setFiltroNivel] = useState('todos');
    const [filtroAtivo, setFiltroAtivo] = useState('ativos'); // 'ativos' | 'inativos' | 'todos'
    const [paginaAtual, setPaginaAtual] = useState(1);
    const [itensPorPagina, setItensPorPagina] = useState(15);
    const [copiadoId, setCopiadoId] = useState(null);

    const API_URL = '/api';

    const obterNivelUsuario = () => {
        try {
            const savedUser = localStorage.getItem('user');
            return savedUser ? JSON.parse(savedUser).nivel : '';
        } catch {
            return '';
        }
    };

    const carregar = () => {
        setLoading(true);
        fetch(`${API_URL}/usuarios?todos=1`, {
            headers: { "x-usuario-nivel": obterNivelUsuario() }
        })
        .then(res => res.json())
        .then(data => setUsuarios(Array.isArray(data) ? data : []))
        .catch(err => console.error("Erro ao carregar lista de usuários:", err))
        .finally(() => setLoading(false));
    };

    useEffect(() => { carregar(); }, []);

    useEffect(() => {
        setPaginaAtual(1);
    }, [busca, filtroNivel, filtroAtivo, itensPorPagina]);

    const abrirModal = (modo, dados = { nivel: 'usuario' }) => {
        setMostrarSenha(false);
        setModal({ aberto: true, modo, dados: { ...dados } });
    };

    const salvar = (e) => {
        e.preventDefault();
        const metodo = modal.modo === 'novo' ? 'POST' : 'PUT';
        const url = modal.modo === 'novo' ? `${API_URL}/usuarios` : `${API_URL}/usuarios/${modal.dados.id}`;

        fetch(url, {
            method: metodo,
            headers: { 
                'Content-Type': 'application/json',
                'x-usuario-nivel': obterNivelUsuario()
            },
            body: JSON.stringify(modal.dados)
        }).then((res) => {
            if (res.ok) {
                setModal({ aberto: false, modo: 'novo', dados: {} });
                carregar();
            } else {
                alert("Erro ao salvar o usuário. Verifique se o login já está em uso ou suas permissões.");
            }
        }).catch(err => console.error("Erro na requisição:", err));
    };

    const desativar = (u) => {
        if (window.confirm(`Deseja desativar o acesso de "${u.nome}" (${u.login})?\nO histórico de chamados e EPIs será preservado.`)) {
            fetch(`${API_URL}/usuarios/${u.id}`, { 
                method: 'DELETE',
                headers: { "x-usuario-nivel": obterNivelUsuario() }
            }).then((res) => {
                if (res.ok) {
                    carregar();
                } else {
                    alert("Erro ao desativar usuário. Certifique-se de que não é o Administrador Mestre.");
                }
            }).catch(err => console.error("Erro na desativação:", err));
        }
    };

    const reativar = (u) => {
        if (window.confirm(`Deseja reativar o acesso de "${u.nome}" (${u.login})?`)) {
            fetch(`${API_URL}/usuarios/${u.id}/reativar`, { 
                method: 'PATCH',
                headers: { "x-usuario-nivel": obterNivelUsuario() }
            }).then((res) => {
                if (res.ok) {
                    carregar();
                } else {
                    alert("Erro ao reativar usuário.");
                }
            }).catch(err => console.error("Erro na reativação:", err));
        }
    };

    const copiarLogin = (id, login) => {
        navigator.clipboard?.writeText(login);
        setCopiadoId(id);
        setTimeout(() => setCopiadoId(null), 1500);
    };

    const getBadge = (nivel) => {
        const styles = {
            admin: 'bg-slate-900 text-white',
            coordenador: 'bg-blue-600 text-white',
            tecnico: 'bg-emerald-600 text-white',
            usuario: 'bg-slate-200 text-slate-700'
        };
        return styles[nivel] || styles.usuario;
    };

    const getLabelNivel = (nivel) => {
        const labels = {
            admin: 'Administrador',
            coordenador: 'Coordenador',
            tecnico: 'Técnico',
            usuario: 'Solicitante'
        };
        return labels[nivel] || nivel;
    };

    // Filtragem e Ordenação Alfabética
    const usuariosFiltrados = usuarios
        .filter(u => {
            const isAtivo = Number(u.ativo ?? 1) === 1;
            if (filtroAtivo === 'ativos' && !isAtivo) return false;
            if (filtroAtivo === 'inativos' && isAtivo) return false;

            const termo = busca.toLowerCase();
            const matchBusca =
                u.nome?.toLowerCase().includes(termo) ||
                u.login?.toLowerCase().includes(termo);
            const matchNivel = filtroNivel === 'todos' ? true : u.nivel === filtroNivel;
            return matchBusca && matchNivel;
        })
        .sort((a, b) => (a.nome || '').localeCompare(b.nome || 'pt-BR'));

    // Cálculo da Paginação
    const totalPaginas = Math.max(1, Math.ceil(usuariosFiltrados.length / itensPorPagina));
    const paginaSegura = Math.min(paginaAtual, totalPaginas);
    const indiceInicio = (paginaSegura - 1) * itensPorPagina;
    const indiceFim = indiceInicio + itensPorPagina;
    const usuariosPaginados = usuariosFiltrados.slice(indiceInicio, indiceFim);

    const gerarNumerosPaginas = () => {
        const paginas = [];
        if (totalPaginas <= 7) {
            for (let i = 1; i <= totalPaginas; i++) paginas.push(i);
        } else {
            paginas.push(1);
            if (paginaSegura > 3) paginas.push('...');
            const inicio = Math.max(2, paginaSegura - 1);
            const fim = Math.min(totalPaginas - 1, paginaSegura + 1);
            for (let i = inicio; i <= fim; i++) paginas.push(i);
            if (paginaSegura < totalPaginas - 2) paginas.push('...');
            paginas.push(totalPaginas);
        }
        return paginas;
    };

    // Contadores (considerando apenas contas ativas)
    const usuariosAtivos = usuarios.filter(u => Number(u.ativo ?? 1) === 1);
    const totalInativos = usuarios.length - usuariosAtivos.length;
    const totalAdmins = usuariosAtivos.filter(u => u.nivel === 'admin' || u.nivel === 'coordenador').length;
    const totalTecnicos = usuariosAtivos.filter(u => u.nivel === 'tecnico').length;

    return (
        <div className="animate-in fade-in duration-500">
            {/* CABEÇALHO */}
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-6">
                <div>
                    <h1 className="text-2xl font-black text-slate-800">GESTÃO DE ACESSOS</h1>
                    <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">
                        Usuários e Permissões do Sistema
                    </p>
                </div>
                <button 
                    onClick={() => abrirModal('novo', { nivel: 'usuario' })}
                    className="bg-blue-600 text-white px-6 py-3 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-blue-700 transition-all shadow-lg shadow-blue-100 self-start sm:self-auto"
                >
                    + Novo Usuário
                </button>
            </div>

            {/* CARDS DE RESUMO */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
                <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Contas Ativas</span>
                    <span className="text-2xl font-black text-slate-800">{usuariosAtivos.length}</span>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Gestão / Admin</span>
                    <span className="text-2xl font-black text-blue-600">{totalAdmins}</span>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Equipe Técnica</span>
                    <span className="text-2xl font-black text-emerald-600">{totalTecnicos}</span>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Desativados</span>
                    <span className="text-2xl font-black text-rose-500">{totalInativos}</span>
                </div>
            </div>

            {/* BARRA DE BUSCA E FILTROS */}
            <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm grid grid-cols-1 sm:grid-cols-4 gap-4 mb-6">
                <div className="sm:col-span-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Buscar Colaborador</label>
                    <input
                        type="text"
                        placeholder="🔍 Digite o nome ou login de acesso..."
                        value={busca}
                        onChange={e => setBusca(e.target.value)}
                        className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold outline-none bg-slate-50 focus:border-blue-500 text-black"
                    />
                </div>
                <div>
                    <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Perfil</label>
                    <select
                        value={filtroNivel}
                        onChange={e => setFiltroNivel(e.target.value)}
                        className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold outline-none bg-slate-50 focus:border-blue-500 text-slate-700 cursor-pointer"
                    >
                        <option value="todos">⭐ Todos os Perfis</option>
                        <option value="admin">🛡️ Administrador</option>
                        <option value="coordenador">📋 Coordenador</option>
                        <option value="tecnico">🔧 Técnico</option>
                        <option value="usuario">👤 Solicitante</option>
                    </select>
                </div>
                <div>
                    <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Status da Conta</label>
                    <select
                        value={filtroAtivo}
                        onChange={e => setFiltroAtivo(e.target.value)}
                        className="w-full p-2.5 border-2 border-slate-100 rounded-xl text-xs font-bold outline-none bg-slate-50 focus:border-blue-500 text-slate-700 cursor-pointer"
                    >
                        <option value="ativos">🟢 Apenas Ativos</option>
                        <option value="inativos">🔴 Desativados ({totalInativos})</option>
                        <option value="todos">📋 Todos</option>
                    </select>
                </div>
            </div>

            {/* TABELA DE USUÁRIOS */}
            <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden text-dark">
                <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-100">
                        <tr className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                            <th className="p-5">Nome Completo</th>
                            <th className="p-5">Login</th>
                            <th className="p-5">Nível</th>
                            <th className="p-5 text-center">Status</th>
                            <th className="p-5 text-right">Ações</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                        {loading ? (
                            <tr>
                                <td colSpan="5" className="p-10 text-center text-xs font-bold text-slate-400">
                                    Carregando usuários...
                                </td>
                            </tr>
                        ) : usuariosPaginados.length === 0 ? (
                            <tr>
                                <td colSpan="5" className="p-10 text-center text-xs font-bold text-slate-400 italic">
                                    Nenhum usuário encontrado com os filtros aplicados.
                                </td>
                            </tr>
                        ) : (
                            usuariosPaginados.map(u => {
                                const isAtivo = Number(u.ativo ?? 1) === 1;
                                return (
                                    <tr key={u.id} className={`transition-colors ${isAtivo ? 'hover:bg-slate-50' : 'bg-rose-50/30 opacity-75'}`}>
                                        <td className="p-5 font-bold text-slate-700 uppercase text-xs">{u.nome}</td>
                                        <td className="p-5">
                                            <button
                                                type="button"
                                                onClick={() => copiarLogin(u.id, u.login)}
                                                title="Clique para copiar o login"
                                                className="font-mono text-xs text-blue-600 font-bold hover:bg-blue-50 px-2 py-1 rounded-lg transition-colors inline-flex items-center gap-1.5"
                                            >
                                                <span>{u.login}</span>
                                                <span className="text-[10px] text-slate-400">
                                                    {copiadoId === u.id ? '✓ copiado' : '📋'}
                                                </span>
                                            </button>
                                        </td>
                                        <td className="p-5">
                                            <span className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-widest ${getBadge(u.nivel)}`}>
                                                {getLabelNivel(u.nivel)}
                                            </span>
                                        </td>
                                        <td className="p-5 text-center">
                                            {isAtivo ? (
                                                <span className="px-2.5 py-1 bg-emerald-100 text-emerald-700 rounded-full text-[9px] font-black uppercase">
                                                    Ativo
                                                </span>
                                            ) : (
                                                <span className="px-2.5 py-1 bg-rose-100 text-rose-700 rounded-full text-[9px] font-black uppercase">
                                                    Desativado
                                                </span>
                                            )}
                                        </td>
                                        <td className="p-5 text-right space-x-1">
                                            <button 
                                                onClick={() => abrirModal('editar', u)}
                                                title="Editar usuário / Redefinir senha"
                                                className="px-3 py-1.5 bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-600 rounded-xl text-[10px] font-black uppercase transition-colors"
                                            >
                                                ✏️ Editar
                                            </button>
                                            {isAtivo ? (
                                                <button 
                                                    onClick={() => desativar(u)}
                                                    title="Desativar acesso"
                                                    className="px-2.5 py-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl text-xs transition-colors"
                                                >
                                                    🚫
                                                </button>
                                            ) : (
                                                <button 
                                                    onClick={() => reativar(u)}
                                                    title="Reativar acesso"
                                                    className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white rounded-xl text-[10px] font-black uppercase transition-colors"
                                                >
                                                    ♻️ Reativar
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>

                {/* RODAPÉ DE PAGINAÇÃO */}
                {usuariosFiltrados.length > 0 && (
                    <div className="px-6 py-4 bg-slate-50/70 border-t border-slate-100 flex flex-col sm:flex-row justify-between items-center gap-4">
                        <div className="flex items-center gap-3 text-xs font-bold text-slate-500">
                            <span>
                                Mostrando <strong className="text-slate-800">{indiceInicio + 1}</strong> a{' '}
                                <strong className="text-slate-800">{Math.min(indiceFim, usuariosFiltrados.length)}</strong> de{' '}
                                <strong className="text-slate-800">{usuariosFiltrados.length}</strong> usuários
                            </span>

                            <select
                                value={itensPorPagina}
                                onChange={e => setItensPorPagina(Number(e.target.value))}
                                className="p-1.5 border border-slate-200 rounded-lg bg-white text-slate-700 font-bold text-[11px] outline-none cursor-pointer"
                            >
                                <option value={15}>15 / pág</option>
                                <option value={30}>30 / pág</option>
                                <option value={50}>50 / pág</option>
                                <option value={100}>100 / pág</option>
                            </select>
                        </div>

                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                disabled={paginaSegura === 1}
                                onClick={() => setPaginaAtual(p => Math.max(1, p - 1))}
                                className="px-3 py-1.5 rounded-xl text-xs font-black border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition-all"
                            >
                                ‹ Anterior
                            </button>

                            {gerarNumerosPaginas().map((pag, idx) =>
                                pag === '...' ? (
                                    <span key={`dots-${idx}`} className="px-2 text-xs font-bold text-slate-400">
                                        ...
                                    </span>
                                ) : (
                                    <button
                                        key={pag}
                                        type="button"
                                        onClick={() => setPaginaAtual(pag)}
                                        className={`w-8 h-8 rounded-xl text-xs font-black transition-all ${
                                            paginaSegura === pag
                                                ? 'bg-blue-600 text-white shadow-sm'
                                                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                                        }`}
                                    >
                                        {pag}
                                    </button>
                                )
                            )}

                            <button
                                type="button"
                                disabled={paginaSegura === totalPaginas}
                                onClick={() => setPaginaAtual(p => Math.min(totalPaginas, p + 1))}
                                className="px-3 py-1.5 rounded-xl text-xs font-black border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition-all"
                            >
                                Próxima ›
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* MODAL INTEGRADO */}
            {modal.aberto && (
                <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <form onSubmit={salvar} className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in duration-200 text-dark">
                        <div className={`p-6 text-white font-black uppercase text-xs tracking-widest flex justify-between items-center ${modal.modo === 'novo' ? 'bg-blue-600' : 'bg-slate-800'}`}>
                            <span>{modal.modo === 'novo' ? 'Cadastrar Usuário' : 'Editar Usuário'}</span>
                            <button type="button" onClick={() => setModal({ aberto: false, modo: 'novo', dados: {} })}>✕</button>
                        </div>
                        <div className="p-8 space-y-4">
                            <div>
                                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Nome Completo *</label>
                                <input 
                                    type="text" placeholder="Ex: João da Silva" required
                                    className="w-full border-2 border-slate-100 rounded-xl p-3 outline-none focus:border-blue-400 font-bold text-black bg-white"
                                    value={modal.dados.nome || ''} 
                                    onChange={e => setModal({...modal, dados: {...modal.dados, nome: e.target.value}})}
                                />
                            </div>

                            <div>
                                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Login de Acesso *</label>
                                <input 
                                    type="text" placeholder="Ex: joao.silva" required
                                    className="w-full border-2 border-slate-100 rounded-xl p-3 outline-none focus:border-blue-400 font-bold text-black bg-white"
                                    value={modal.dados.login || ''} 
                                    onChange={e => setModal({...modal, dados: {...modal.dados, login: e.target.value.trim()}})}
                                />
                            </div>

                            <div>
                                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">
                                    {modal.modo === 'novo' ? 'Senha Inicial *' : 'Nova Senha (deixe em branco para manter)'}
                                </label>
                                <div className="relative">
                                    <input 
                                        type={mostrarSenha ? 'text' : 'password'}
                                        placeholder={modal.modo === 'novo' ? 'Digite a senha...' : '••••••••'}
                                        required={modal.modo === 'novo'}
                                        className="w-full border-2 border-slate-100 rounded-xl p-3 pr-12 outline-none focus:border-blue-400 font-bold text-black bg-white"
                                        onChange={e => setModal({...modal, dados: {...modal.dados, [modal.modo === 'novo' ? 'senha' : 'senha_nova']: e.target.value}})}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setMostrarSenha(!mostrarSenha)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 hover:text-slate-700"
                                    >
                                        {mostrarSenha ? '🙈' : '👁️'}
                                    </button>
                                </div>
                            </div>

                            <div>
                                <label className="text-[10px] font-black text-slate-400 uppercase block mb-1">Perfil de Permissão *</label>
                                <select 
                                    className="w-full border-2 border-slate-100 rounded-xl p-3 font-bold text-slate-700 bg-white outline-none focus:border-blue-400"
                                    value={modal.dados.nivel || 'usuario'}
                                    onChange={e => setModal({...modal, dados: {...modal.dados, nivel: e.target.value}})}
                                >
                                    <option value="usuario">Solicitante (Abre chamados)</option>
                                    <option value="tecnico">Técnico (Atende OS / Preventivas)</option>
                                    <option value="coordenador">Coordenador (Gestão e Relatórios)</option>
                                    <option value="admin">Administrador (Acesso Total)</option>
                                </select>
                            </div>

                            <div className="flex gap-3 pt-4">
                                <button type="button" onClick={() => setModal({ aberto: false, modo: 'novo', dados: {} })} className="flex-1 bg-slate-100 text-slate-400 py-4 rounded-2xl font-black text-xs uppercase hover:bg-slate-200 transition-colors">Cancelar</button>
                                <button type="submit" className="flex-[2] bg-blue-600 text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all">Salvar Alterações</button>
                            </div>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
};

export default Usuarios;