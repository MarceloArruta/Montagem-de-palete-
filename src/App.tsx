/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { 
  Package, 
  Plus, 
  Trash2, 
  Layers, 
  RotateCcw, 
  Play, 
  AlertCircle,
  ChevronRight,
  CheckCircle2,
  Info
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { PRODUCT_DB } from './data/products';
import { ChosenProduct, PalletLayer, PalletItem } from './types';

export default function App() {
  // Inicialização do estado com dados do LocalStorage (Lazy Initialization)
  const [chosenProducts, setChosenProducts] = useState<ChosenProduct[]>(() => {
    const saved = localStorage.getItem('palletizer_products');
    return saved ? JSON.parse(saved) : [];
  });
  
  const [palletLayers, setPalletLayers] = useState<PalletLayer[]>(() => {
    const saved = localStorage.getItem('palletizer_layers');
    return saved ? JSON.parse(saved) : [];
  });

  const [inputCodes, setInputCodes] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Efeito para salvar os dados sempre que houver alteração
  React.useEffect(() => {
    localStorage.setItem('palletizer_products', JSON.stringify(chosenProducts));
  }, [chosenProducts]);

  React.useEffect(() => {
    localStorage.setItem('palletizer_layers', JSON.stringify(palletLayers));
  }, [palletLayers]);

  const handleAddProducts = () => {
    const codes = inputCodes.split(/[\s,;]+/).filter(c => c.trim() !== "");
    if (codes.length === 0) return;

    const notFound: string[] = [];
    const newProducts: ChosenProduct[] = [];

    codes.forEach(code => {
      if (PRODUCT_DB[code]) {
        newProducts.push({
          ...PRODUCT_DB[code],
          codOriginal: code,
          idUnico: `${Date.now()}-${Math.random()}`,
          qtd: 0
        });
      } else {
        if (!notFound.includes(code)) notFound.push(code);
      }
    });

    if (notFound.length > 0) {
      setError(`CÓDIGO NÃO ENCONTRADO: ${notFound.join(", ")}`);
      setTimeout(() => setError(null), 5000);
    }

    setChosenProducts(prev => [...prev, ...newProducts]);
    setInputCodes('');
  };

  const handleRemoveProduct = (id: string) => {
    setChosenProducts(prev => prev.filter(p => p.idUnico !== id));
  };

  const handleUpdateQtd = (id: string, qtd: number) => {
    setChosenProducts(prev => prev.map(p => 
      p.idUnico === id ? { ...p, qtd: Math.max(0, qtd) } : p
    ));
  };

  const handleClearAll = () => {
    setChosenProducts([]);
    setPalletLayers([]);
    setInputCodes('');
  };

  const toggleLayerCompletion = (layerId: string) => {
    setPalletLayers(prev => prev.map(layer => 
      layer.id === layerId ? { ...layer, completed: !layer.completed } : layer
    ));
  };

  const generatePallet = () => {
    const validItems = chosenProducts.filter(p => p.qtd > 0);
    if (validItems.length === 0) {
      setError("Insira a quantidade de fardos para pelo menos um produto!");
      setTimeout(() => setError(null), 3000);
      return;
    }

    // Clone and prepare items for processing
    const itemsToProcess = validItems.map(item => ({
      ...item,
      qtdRestante: item.qtd
    }));

    const layers: PalletLayer[] = [];

    while (itemsToProcess.some(i => i.qtdRestante > 0)) {
      let bestAttempt: PalletLayer = { id: '', percentual: 0, itens: [], altura: 0, completed: false };

      // Monte Carlo: 50 attempts to find the best layer configuration
      for (let t = 0; t < 50; t++) {
        let currentAttempt: PalletLayer = { id: '', percentual: 0, itens: [], altura: 0, completed: false };
        const tempItems = JSON.parse(JSON.stringify(itemsToProcess));
        const available = tempItems.filter((i: any) => i.qtdRestante > 0);
        
        if (available.length === 0) break;

        // Pick a base product to define layer height
        const base = available[Math.floor(Math.random() * available.length)];
        currentAttempt.altura = base.altura;

        let safetyLoop = 0;
        while (currentAttempt.percentual < 101 && safetyLoop < 200) {
          safetyLoop++;
          const candidates = tempItems.filter((i: any) => i.qtdRestante > 0 && (
            Math.abs(i.altura - currentAttempt.altura) <= 2 || 
            (Math.abs((i.altura * 2) - currentAttempt.altura) <= 2 && i.qtdRestante >= 2)
          ));

          if (candidates.length === 0) break;

          // Define o pool de candidatos priorizando a mesma classe do produto base da camada
          const sameClassCandidates = candidates.filter((i: any) => i.classe === base.classe);
          const pool = sameClassCandidates.length > 0 ? sameClassCandidates : candidates;

          // Seleciona um produto (o primeiro disponível para ser mais determinístico)
          const p = pool[0];
          const isStacked = Math.abs((p.altura * 2) - currentAttempt.altura) <= 2;
          
          const unitCost = isStacked ? p.percFardo * 2 : p.percFardo;
          const unitQtd = isStacked ? 2 : 1;

          // Calcula quanto espaço sobra e quantos "blocos" (1 ou 2 fardos) cabem
          const spaceLeft = 101.5 - currentAttempt.percentual;
          const maxUnitsBySpace = Math.floor(spaceLeft / unitCost);
          const maxUnitsByStock = Math.floor(p.qtdRestante / unitQtd);
          
          // Pega o máximo possível respeitando o estoque e o espaço
          const unitsToUse = Math.min(maxUnitsBySpace, maxUnitsByStock);

          if (unitsToUse > 0) {
            const totalQtd = unitsToUse * unitQtd;
            const totalCost = unitsToUse * unitCost;

            currentAttempt.percentual += totalCost;
            currentAttempt.itens.push({ 
              ...p, 
              qtdUsada: totalQtd, 
              stack: isStacked ? "2x" : "" 
            });
            p.qtdRestante -= totalQtd;
          }
          
          // Marca como processado para esta tentativa de camada para não entrar em loop
          p.qtdRestante = 0; 
        }

        if (currentAttempt.percentual > bestAttempt.percentual) {
          bestAttempt = currentAttempt;
          if (currentAttempt.percentual >= 97 && currentAttempt.percentual <= 101) break;
        }
      }

      if (bestAttempt.itens.length > 0) {
        bestAttempt.itens.forEach(usedItem => {
          const original = itemsToProcess.find(orig => orig.idUnico === usedItem.idUnico);
          if (original) original.qtdRestante -= usedItem.qtdUsada;
        });
        bestAttempt.id = `${Date.now()}-${layers.length}`;
        layers.push(bestAttempt);
      } else {
        break;
      }
    }

    setPalletLayers(layers);
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 font-sans p-4 md:p-8">
      <div className="max-w-4xl mx-auto space-y-8">
        
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
              <Layers className="text-indigo-600" />
              Paletizador Inteligente
            </h1>
            <p className="text-slate-500">Otimização de carregamento e logística de fardos</p>
          </div>
          <div className="flex items-center gap-2">
            <button 
              onClick={handleClearAll}
              className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors flex items-center gap-2"
            >
              <RotateCcw size={16} />
              Limpar Tudo
            </button>
          </div>
        </header>

        {/* Input Card */}
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-4">
          <div className="flex items-center gap-2 text-indigo-600 font-semibold mb-2">
            <Plus size={20} />
            <h2>Adicionar Produtos</h2>
          </div>
          <div className="space-y-4">
            <textarea 
              value={inputCodes}
              onChange={(e) => {
                setInputCodes(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Cole os códigos dos produtos aqui (ex: 100002199 100002202)"
              className={`w-full h-24 p-4 rounded-xl transition-all resize-none outline-none border-2 ${
                error 
                ? 'border-red-400 bg-red-50 focus:ring-red-500' 
                : 'bg-slate-50 border-slate-200 focus:ring-indigo-500 focus:border-indigo-500'
              }`}
            />
            <button 
              onClick={handleAddProducts}
              className="w-full py-3 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-200 flex items-center justify-center gap-2"
            >
              Adicionar à Lista
            </button>
          </div>
          
          <AnimatePresence>
            {error && (
              <motion.div 
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="flex items-start gap-2 p-4 bg-red-100 border border-red-200 text-red-700 rounded-xl text-sm font-medium shadow-sm"
              >
                <AlertCircle size={18} className="mt-0.5 shrink-0" />
                <div>
                  <p className="font-bold">Atenção!</p>
                  <p>{error}</p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* List Section */}
        <AnimatePresence>
          {chosenProducts.length > 0 && (
            <motion.section 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden"
            >
              <div className="p-6 border-bottom border-slate-100 flex items-center justify-between bg-slate-50/50">
                <h3 className="font-bold text-slate-800 flex items-center gap-2">
                  <Package size={20} className="text-slate-400" />
                  Produtos na Fila ({chosenProducts.length})
                </h3>
              </div>
              
              <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                {chosenProducts.map((product) => (
                  <div key={product.idUnico} className="p-4 flex items-center justify-between hover:bg-slate-50 transition-colors">
                    <div className="flex-1 min-w-0 pr-4">
                      <p className="font-semibold text-slate-800 truncate">{product.nome}</p>
                      <div className="flex items-center gap-3 text-xs text-slate-500 mt-1">
                        <span className="bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded font-bold">{product.classe}</span>
                        <span className="bg-slate-100 px-2 py-0.5 rounded">Alt: {product.altura}cm</span>
                        <span className="bg-slate-100 px-2 py-0.5 rounded">Fardos/Camada: {Math.round(100/product.percFardo)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="flex flex-col items-end">
                        <label className="text-[10px] uppercase font-bold text-slate-400 mb-1">Qtd Fardos</label>
                        <input 
                          type="number" 
                          value={product.qtd}
                          onChange={(e) => handleUpdateQtd(product.idUnico, parseInt(e.target.value))}
                          className="w-20 p-2 text-center font-bold bg-white border-2 border-indigo-100 rounded-lg focus:border-indigo-500 outline-none transition-colors"
                        />
                      </div>
                      <button 
                        onClick={() => handleRemoveProduct(product.idUnico)}
                        className="p-2 text-slate-300 hover:text-red-500 transition-colors"
                      >
                        <Trash2 size={20} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-6 bg-slate-50 border-t border-slate-100">
                <button 
                  onClick={generatePallet}
                  className="w-full py-4 bg-emerald-600 text-white font-black text-lg rounded-xl hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-200 flex items-center justify-center gap-3"
                >
                  <Play size={24} fill="currentColor" />
                  GERAR PALETE
                </button>
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {/* Results Section */}
        {palletLayers.length > 0 && (
          <section className="space-y-6">
            <div className="flex items-center gap-2 text-slate-800 font-bold text-xl">
              <ChevronRight className="text-indigo-600" />
              Palete Gerado ({palletLayers.length} Camadas)
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {palletLayers.map((layer, idx) => (
                <motion.div 
                  key={layer.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ 
                    opacity: layer.completed ? 0.6 : 1, 
                    y: 0,
                    scale: layer.completed ? 0.98 : 1
                  }}
                  transition={{ delay: idx * 0.1 }}
                  className={`bg-white border-2 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-all ${
                    layer.completed ? 'border-emerald-200 bg-emerald-50/10' : 'border-slate-200'
                  }`}
                >
                  <div className={`p-4 flex justify-between items-center transition-colors ${
                    layer.completed ? 'bg-emerald-600' : 'bg-slate-900'
                  } text-white`}>
                    <div className="flex items-center gap-3">
                      <div>
                        <span className="text-xs font-bold uppercase opacity-60">Camada</span>
                        <p className="text-xl font-black">{idx + 1}</p>
                      </div>
                      {layer.completed && (
                        <div className="bg-white/20 p-1 rounded-full">
                          <CheckCircle2 size={20} className="text-white" />
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <span className="text-xs font-bold uppercase opacity-60">Ocupação</span>
                        <p className={`text-xl font-black ${
                          layer.completed ? 'text-white' : (layer.percentual > 100 ? 'text-orange-400' : 'text-emerald-400')
                        }`}>
                          {layer.percentual.toFixed(1)}%
                        </p>
                      </div>
                      <button 
                        onClick={() => toggleLayerCompletion(layer.id)}
                        className={`p-2 rounded-lg transition-all ${
                          layer.completed 
                          ? 'bg-white text-emerald-600 hover:bg-emerald-50' 
                          : 'bg-white/10 text-white hover:bg-white/20'
                        }`}
                        title={layer.completed ? "Marcar como pendente" : "Marcar como concluída"}
                      >
                        <CheckCircle2 size={20} />
                      </button>
                    </div>
                  </div>
                  
                  <div className={`p-4 flex items-center gap-2 text-sm font-medium border-b transition-colors ${
                    layer.completed ? 'bg-emerald-50 text-emerald-700 border-emerald-100' : 'bg-indigo-50/50 text-indigo-700 border-indigo-100'
                  }`}>
                    <Info size={14} />
                    Altura da Camada: {layer.altura}cm
                  </div>

                  <div className={`p-4 space-y-4 transition-all ${layer.completed ? 'grayscale-[0.5]' : ''}`}>
                    {/* Grouping items for display */}
                    {Object.values(layer.itens.reduce((acc: any, item) => {
                      const key = `${item.nome}-${item.stack}`;
                      if (!acc[key]) acc[key] = { ...item, totalQtd: 0 };
                      acc[key].totalQtd += item.qtdUsada;
                      return acc;
                    }, {})).map((item: any, iIdx) => (
                      <div key={iIdx} className="border-l-4 border-indigo-500 pl-3 py-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded font-bold uppercase">{item.classe}</span>
                          <p className="text-xs font-bold text-slate-500 uppercase truncate">{item.nome}</p>
                        </div>
                        <div className="flex items-baseline gap-2">
                          <span className="text-lg font-black text-slate-900">
                            {item.stack === "2x" ? `${item.totalQtd / 2} Fardos (Empilhados)` : `${item.totalQtd} Fardos`}
                          </span>
                          {item.stack === "2x" && (
                            <span className="text-[10px] bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded font-bold">2x</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.div>
              ))}
            </div>
          </section>
        )}

      </div>
    </div>
  );
}
