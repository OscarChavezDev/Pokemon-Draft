import { useState, useMemo, useEffect } from 'react';
import { POKEMON_DATA, ROLES, DRAFT_RULES } from '@/lib/pokemon-data';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { X, RotateCcw, Pin, Star, Plus } from 'lucide-react';

const TEAM_MEMBERS = ['Myst1Q', 'Stark', 'Sonic4D', 'Sclash', 'Muted', 'Kyubi'] as const;
const PINNED_STORAGE_KEY = 'unite-draft-pinned-pokemon';
const FAVORITES_STORAGE_KEY = 'unite-team-favorites';

interface DraftState {
  mode: 'Default';
  team1Picks: string[];
  team2Picks: string[];
  team1Bans: string[];
  team2Bans: string[];
  currentTeam: 'team1' | 'team2';
  phase: 'banning' | 'picking' | 'complete';
  searchQuery: string;
  roleFilters: Set<string>;
  timer: number | null;
  timerActive: boolean;
  pinnedPokemon: Set<string>;
}

type TeamFavorites = Record<string, string[]>;

function loadPinnedFromStorage(): Set<string> {
  try {
    const stored = localStorage.getItem(PINNED_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) return new Set(parsed);
    }
  } catch { /* ignore */ }
  return new Set();
}

function savePinnedToStorage(pinned: Set<string>): void {
  try { localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify([...pinned])); } catch { /* ignore */ }
}

function loadFavoritesFromStorage(): TeamFavorites {
  try {
    const stored = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (stored) return JSON.parse(stored);
  } catch { /* ignore */ }
  return {};
}

function saveFavoritesToStorage(favorites: TeamFavorites): void {
  try { localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favorites)); } catch { /* ignore */ }
}

export default function DraftSimulator() {
  const [draftState, setDraftState] = useState<DraftState>({
    mode: 'Default',
    team1Picks: [],
    team2Picks: [],
    team1Bans: [],
    team2Bans: [],
    currentTeam: 'team1',
    phase: 'banning',
    searchQuery: '',
    roleFilters: new Set(),
    timer: null,
    timerActive: false,
    pinnedPokemon: loadPinnedFromStorage(),
  });

  const [selectedMember, setSelectedMember] = useState<string | null>(null);
  const [teamFavorites, setTeamFavorites] = useState<TeamFavorites>(loadFavoritesFromStorage);
  const [addingFavorite, setAddingFavorite] = useState(false);
  const [favSearchQuery, setFavSearchQuery] = useState('');

  // Get all selected Pokémon (picks + bans)
  const selectedPokemons = useMemo(() => {
    return new Set([
      ...draftState.team1Picks,
      ...draftState.team2Picks,
      ...draftState.team1Bans,
      ...draftState.team2Bans,
    ]);
  }, [draftState]);

  // Filter Pokémon based on search and role
  const filteredPokemon = useMemo(() => {
    const filtered = POKEMON_DATA.filter((pokemon) => {
      const matchesSearch = pokemon.name
        .toLowerCase()
        .includes(draftState.searchQuery.toLowerCase());
      const matchesRole =
        draftState.roleFilters.size === 0 || draftState.roleFilters.has(pokemon.role);
      const notSelected = !selectedPokemons.has(pokemon.name);

      return matchesSearch && matchesRole && notSelected;
    });

    // Separate pinned and unpinned
    const pinned = filtered.filter((p) => draftState.pinnedPokemon.has(p.name));
    const unpinned = filtered.filter((p) => !draftState.pinnedPokemon.has(p.name));

    return [...pinned, ...unpinned];
  }, [draftState.searchQuery, draftState.roleFilters, selectedPokemons, draftState.pinnedPokemon]);

  // Persist pinned Pokémon to localStorage whenever they change
  useEffect(() => {
    savePinnedToStorage(draftState.pinnedPokemon);
  }, [draftState.pinnedPokemon]);

  // Persist favorites to localStorage
  useEffect(() => {
    saveFavoritesToStorage(teamFavorites);
  }, [teamFavorites]);

  // Timer effect
  useEffect(() => {
    if (!draftState.timerActive || draftState.timer === null) return;

    const interval = setInterval(() => {
      setDraftState((prev) => {
        if (prev.timer === 0) {
          return { ...prev, timerActive: false };
        }
        return { ...prev, timer: (prev.timer || 0) - 1 };
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [draftState.timerActive, draftState.timer]);

  // Snake draft pick order: T1, T2,T2, T1,T1, T2,T2, T1,T1, T2
  const PICK_ORDER: ('team1' | 'team2')[] = [
    'team1',
    'team2', 'team2',
    'team1', 'team1',
    'team2', 'team2',
    'team1', 'team1',
    'team2',
  ];

  const handleSelectPokemon = (pokemonName: string) => {
    const rules = DRAFT_RULES[draftState.mode];

    if (draftState.phase === 'banning') {
      const currentBans =
        draftState.currentTeam === 'team1'
          ? draftState.team1Bans
          : draftState.team2Bans;

      if (currentBans.length >= rules.bansPerTeam) return;

      setDraftState((prev) => {
        const newState = { ...prev };
        if (prev.currentTeam === 'team1') {
          newState.team1Bans = [...prev.team1Bans, pokemonName];
        } else {
          newState.team2Bans = [...prev.team2Bans, pokemonName];
        }

        const totalBans =
          newState.team1Bans.length + newState.team2Bans.length;
        if (totalBans >= rules.totalBans) {
          newState.phase = 'picking';
          newState.currentTeam = PICK_ORDER[0];
        } else {
          newState.currentTeam = prev.currentTeam === 'team1' ? 'team2' : 'team1';
        }

        return newState;
      });
    } else if (draftState.phase === 'picking') {
      setDraftState((prev) => {
        const newState = { ...prev };
        const totalPicksBefore = prev.team1Picks.length + prev.team2Picks.length;
        const currentTeamInOrder = PICK_ORDER[totalPicksBefore];

        if (!currentTeamInOrder) return prev; // safety

        if (currentTeamInOrder === 'team1') {
          if (prev.team1Picks.length >= rules.picksPerTeam) return prev;
          newState.team1Picks = [...prev.team1Picks, pokemonName];
        } else {
          if (prev.team2Picks.length >= rules.picksPerTeam) return prev;
          newState.team2Picks = [...prev.team2Picks, pokemonName];
        }

        const totalPicksAfter = newState.team1Picks.length + newState.team2Picks.length;
        if (totalPicksAfter >= rules.totalPicks) {
          newState.phase = 'complete' as const;
        } else {
          newState.currentTeam = PICK_ORDER[totalPicksAfter];
        }

        return newState;
      });
    }
  };

  const handleTogglePin = (pokemonName: string) => {
    setDraftState((prev) => {
      const newPinned = new Set(prev.pinnedPokemon);
      if (newPinned.has(pokemonName)) {
        newPinned.delete(pokemonName);
      } else {
        newPinned.add(pokemonName);
      }
      return { ...prev, pinnedPokemon: newPinned };
    });
  };

  const handleRemoveBan = (team: 'team1' | 'team2', index: number) => {
    setDraftState((prev) => {
      const newState = { ...prev };
      if (team === 'team1') {
        newState.team1Bans = prev.team1Bans.filter((_, i) => i !== index);
      } else {
        newState.team2Bans = prev.team2Bans.filter((_, i) => i !== index);
      }
      return newState;
    });
  };

  const handleRemovePick = (team: 'team1' | 'team2', index: number) => {
    setDraftState((prev) => {
      const newState = { ...prev };
      if (team === 'team1') {
        newState.team1Picks = prev.team1Picks.filter((_, i) => i !== index);
      } else {
        newState.team2Picks = prev.team2Picks.filter((_, i) => i !== index);
      }
      return newState;
    });
  };

  const handleReset = () => {
    setDraftState((prev) => ({
      mode: 'Default',
      team1Picks: [],
      team2Picks: [],
      team1Bans: [],
      team2Bans: [],
      currentTeam: 'team1',
      phase: 'banning',
      searchQuery: '',
      roleFilters: new Set(),
      timer: null,
      timerActive: false,
      pinnedPokemon: prev.pinnedPokemon,
    }));
  };

  const handleStartTimer = () => {
    setDraftState((prev) => ({
      ...prev,
      timer: 60,
      timerActive: true,
    }));
  };

  const handleToggleRole = (role: string) => {
    setDraftState((prev) => {
      const newFilters = new Set(prev.roleFilters);
      if (newFilters.has(role)) {
        newFilters.delete(role);
      } else {
        newFilters.add(role);
      }
      return { ...prev, roleFilters: newFilters };
    });
  };

  const handleAddFavorite = (memberName: string, pokemonName: string) => {
    setTeamFavorites((prev) => {
      const current = prev[memberName] || [];
      if (current.includes(pokemonName)) return prev;
      return { ...prev, [memberName]: [...current, pokemonName] };
    });
  };

  const handleRemoveFavorite = (memberName: string, pokemonName: string) => {
    setTeamFavorites((prev) => {
      const current = prev[memberName] || [];
      return { ...prev, [memberName]: current.filter((p) => p !== pokemonName) };
    });
  };

  const rules = DRAFT_RULES[draftState.mode];

  const memberFavorites = selectedMember ? (teamFavorites[selectedMember] || []) : [];

  // Find which team members have a Pokémon as favorite
  const getMembersForPokemon = (pokemonName: string): string[] => {
    return TEAM_MEMBERS.filter((member) => (teamFavorites[member] || []).includes(pokemonName));
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white p-2 overflow-hidden">
      <div className="max-w-full mx-auto">
        {/* Header row */}
        <div className="mb-1 flex items-center gap-3">
          <h1 className="text-base lg:text-xl font-bold whitespace-nowrap">UNITE Draft</h1>
          <span className={`text-[10px] lg:text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${
            draftState.phase === 'complete'
              ? 'bg-green-600/30 text-green-400'
              : draftState.currentTeam === 'team1'
                ? 'bg-blue-600/30 text-blue-400'
                : 'bg-red-600/30 text-red-400'
          }`}>
            {draftState.phase === 'banning'
              ? `${draftState.currentTeam === 'team1' ? '🔵 Team 1' : '🔴 Team 2'} — Ban`
              : draftState.phase === 'picking'
                ? `${draftState.currentTeam === 'team1' ? '🔵 Team 1' : '🔴 Team 2'} — Pick`
                : '✅ Completado'}
          </span>
          <Button onClick={handleReset} variant="outline" size="sm" className="h-6 text-[10px] lg:h-7 lg:text-xs px-2 ml-auto">
            <RotateCcw className="w-3 h-3 mr-1" />Reset
          </Button>
        </div>

        {/* Team Members Bar */}
        <div className="mb-1 bg-slate-800/60 rounded-lg px-2 py-1.5">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <span className="text-[10px] lg:text-xs text-slate-500 font-semibold shrink-0">Equipo:</span>
            {TEAM_MEMBERS.map((member) => (
              <button
                key={member}
                onClick={() => { setSelectedMember(selectedMember === member ? null : member); setAddingFavorite(false); setFavSearchQuery(''); }}
                className={`flex items-center gap-1 px-2 py-1 rounded-md text-[10px] lg:text-xs font-medium transition-all shrink-0 ${selectedMember === member
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                  : 'bg-slate-700/80 text-slate-300 hover:bg-slate-600'
                  }`}
              >
                {member}
                {(teamFavorites[member]?.length || 0) > 0 && (
                  <span className="bg-yellow-500/30 text-yellow-400 rounded-full w-4 h-4 flex items-center justify-center text-[8px] font-bold">
                    {teamFavorites[member].length}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Selected member favorites */}
          {selectedMember && (
            <div className="mt-2 pt-2 border-t border-slate-700">
              <div className="flex items-center gap-2 mb-2">
                <Star className="w-3.5 h-3.5 text-yellow-400" />
                <span className="text-xs font-semibold text-slate-300">Favoritos de {selectedMember}</span>
                <button
                  onClick={() => { setAddingFavorite(!addingFavorite); setFavSearchQuery(''); }}
                  className="ml-auto flex items-center gap-1 text-[10px] bg-purple-600/30 text-purple-300 hover:bg-purple-600/50 px-2 py-1 rounded transition-colors"
                >
                  <Plus className="w-3 h-3" />{addingFavorite ? 'Cerrar' : 'Agregar'}
                </button>
              </div>
              {memberFavorites.length === 0 && !addingFavorite && (
                <p className="text-xs text-slate-500 italic">Sin favoritos. Haz clic en "Agregar" para añadir pokémon.</p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {memberFavorites.map((name) => {
                  const pd = POKEMON_DATA.find((p) => p.name === name);
                  return (
                    <div key={name} className="relative group/fav bg-slate-700 rounded p-1 w-10 h-10 flex items-center justify-center" title={name}>
                      {pd && <img src={pd.image} alt={name} className="w-8 h-8 object-contain" />}
                      <button
                        onClick={() => handleRemoveFavorite(selectedMember, name)}
                        className="absolute -top-1 -right-1 z-20 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-white shadow opacity-100 transition-opacity sm:opacity-0 sm:group-hover/fav:opacity-100"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
              {addingFavorite && (
                <div className="mt-2">
                  <Input
                    type="text" placeholder="Buscar pokémon..." value={favSearchQuery}
                    onChange={(e) => setFavSearchQuery(e.target.value)}
                    className="bg-slate-700 border-slate-600 text-white text-xs h-7 mb-1.5"
                  />
                  <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                    {POKEMON_DATA.filter((p) => p.name.toLowerCase().includes(favSearchQuery.toLowerCase()) && !memberFavorites.includes(p.name)).map((p) => (
                      <button
                        key={p.id}
                        onClick={() => handleAddFavorite(selectedMember, p.name)}
                        className="bg-slate-600 hover:bg-slate-500 rounded p-1 w-9 h-9 flex items-center justify-center transition-colors" title={p.name}
                      >
                        <img src={p.image} alt={p.name} className="w-7 h-7 object-contain" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Main Layout */}
        <div className="flex gap-3 h-[calc(100vh-120px)] lg:h-[calc(100vh-160px)] overflow-hidden">
          {/* Left Panel - Team 1 */}
          <div className="w-[80px] lg:w-[120px] shrink-0 flex flex-col">
            {/* Bans */}
            <div className="flex gap-1 mb-2">
              {Array.from({ length: rules.bansPerTeam }).map((_, idx) => {
                const pokemon = draftState.team1Bans[idx];
                const pokemonData = pokemon ? POKEMON_DATA.find((p) => p.name === pokemon) : null;
                return (
                  <div
                    key={idx}
                    className={`relative w-10 h-10 rounded border-2 flex items-center justify-center group/ban ${pokemon
                      ? 'bg-red-900/40 border-red-700'
                      : 'bg-slate-800/60 border-slate-600 border-dashed'
                      }`}
                    title={pokemon || `Ban ${idx + 1}`}
                  >
                    {pokemonData ? (
                      <img
                        src={pokemonData.image}
                        alt={pokemon}
                        className="w-8 h-8 object-contain grayscale opacity-60"
                      />
                    ) : (
                      <svg className="w-5 h-5 text-slate-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <circle cx="12" cy="12" r="10" />
                        <line x1="4" y1="4" x2="20" y2="20" />
                      </svg>
                    )}
                    {pokemon && (
                      <button
                        onClick={() => handleRemoveBan('team1', idx)}
                        className="absolute -top-1 -right-1 z-20 flex h-5 w-5 items-center justify-center rounded-full bg-red-700 text-white shadow opacity-100 transition-opacity sm:opacity-0 sm:group-hover/ban:opacity-100"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Picks */}
            <div className="flex flex-col gap-1 mt-1">
              {Array.from({ length: rules.picksPerTeam }).map((_, idx) => {
                const pokemon = draftState.team1Picks[idx];
                const pokemonData = pokemon ? POKEMON_DATA.find((p) => p.name === pokemon) : null;
                const members = pokemon ? getMembersForPokemon(pokemon) : [];
                return (
                  <div key={idx} className="flex items-center gap-1">
                    <div
                      className={`relative w-14 h-14 shrink-0 rounded-lg border-2 flex items-center justify-center group/pick overflow-hidden ${pokemon
                        ? 'bg-blue-900/30 border-blue-600'
                        : 'bg-slate-800/40 border-slate-700 border-dashed'
                        }`}
                      title={pokemon || `Pick ${idx + 1}`}
                    >
                      {pokemonData ? (
                        <img src={pokemonData.image} alt={pokemon} className="w-full h-full object-contain p-1" />
                      ) : (
                        <svg className="w-8 h-8 text-slate-700" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                        </svg>
                      )}
                      {pokemon && (
                        <button
                          onClick={() => handleRemovePick('team1', idx)}
                          className="absolute top-0.5 right-0.5 z-20 flex h-5 w-5 items-center justify-center rounded-full bg-slate-950/90 text-white shadow opacity-100 transition-opacity sm:opacity-0 sm:group-hover/pick:opacity-100"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    {members.length > 0 && (
                      <div className="flex flex-col gap-0.5">
                        {members.map((m) => (
                          <span key={m} className="text-[8px] leading-tight bg-purple-600/40 text-purple-300 rounded px-1 truncate max-w-[50px]">{m}</span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Center Panel */}
          <div className="flex-1 min-w-0 flex flex-col">
            {/* Search and Role Filters */}
            <div className="mb-2">
              <Input
                type="text" placeholder="Buscar..."
                value={draftState.searchQuery}
                onChange={(e) => setDraftState((prev) => ({ ...prev, searchQuery: e.target.value }))}
                className="bg-slate-700 border-slate-600 text-white text-sm h-8 mb-2"
              />
              <div className="flex flex-wrap gap-1">
                {ROLES.map((role) => (
                  <button
                    key={role}
                    onClick={() => handleToggleRole(role)}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-all ${draftState.roleFilters.has(role)
                      ? 'bg-purple-600 text-white'
                      : 'bg-slate-700 text-slate-400 hover:bg-slate-600'
                      }`}
                  >
                    {role}
                  </button>
                ))}
              </div>
            </div>

            {/* Pokémon Grid - LARGE */}
            <div className="flex-1 overflow-y-auto">
              <div className="grid grid-cols-5 sm:grid-cols-6 md:grid-cols-7 lg:grid-cols-7 gap-2">
                {filteredPokemon.map((pokemon) => (
                  <div
                    key={pokemon.id}
                    className="relative bg-slate-700 hover:bg-slate-600 border-2 border-slate-600 hover:border-slate-500 rounded-lg p-2 text-center transition-all group cursor-pointer hover:scale-105"
                    onClick={() => handleSelectPokemon(pokemon.name)}
                  >
                    {/* Pin Button */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTogglePin(pokemon.name);
                      }}
                      className={`absolute top-0.5 right-0.5 transition-opacity bg-slate-800/80 p-1 rounded z-10 ${
                        draftState.pinnedPokemon.has(pokemon.name) ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                      title={draftState.pinnedPokemon.has(pokemon.name) ? 'Unpin' : 'Pin'}
                    >
                      {draftState.pinnedPokemon.has(pokemon.name) ? (
                        <Pin className="w-4 h-4 text-yellow-400 fill-yellow-400" />
                      ) : (
                        <Pin className="w-4 h-4 text-slate-400" />
                      )}
                    </button>

                    {/* Pokémon Image */}
                    <img
                      src={pokemon.image}
                      alt={pokemon.name}
                      className="w-full h-24 object-contain"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="100" height="100"%3E%3Crect fill="%23555" width="100" height="100"/%3E%3C/svg%3E';
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Panel - Team 2 */}
          <div className="w-[80px] lg:w-[120px] shrink-0 flex flex-col ">
            {/* Bans */}
            <div className="flex gap-1 mb-2 justify-end">
              {Array.from({ length: rules.bansPerTeam }).map((_, idx) => {
                const pokemon = draftState.team2Bans[idx];
                const pokemonData = pokemon ? POKEMON_DATA.find((p) => p.name === pokemon) : null;
                return (
                  <div
                    key={idx}
                    className={`relative w-10 h-10 rounded border-2 flex items-center justify-center group/ban ${pokemon
                      ? 'bg-red-900/40 border-red-700'
                      : 'bg-slate-800/60 border-slate-600 border-dashed'
                      }`}
                    title={pokemon || `Ban ${idx + 1}`}
                  >
                    {pokemonData ? (
                      <img
                        src={pokemonData.image}
                        alt={pokemon}
                        className="w-8 h-8 object-contain grayscale opacity-60"
                      />
                    ) : (
                      <svg className="w-5 h-5 text-slate-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <circle cx="12" cy="12" r="10" />
                        <line x1="4" y1="4" x2="20" y2="20" />
                      </svg>
                    )}
                    {pokemon && (
                      <button
                        onClick={() => handleRemoveBan('team2', idx)}
                        className="absolute -top-1 -right-1 z-20 flex h-5 w-5 items-center justify-center rounded-full bg-red-700 text-white shadow opacity-100 transition-opacity sm:opacity-0 sm:group-hover/ban:opacity-100"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Picks */}
            <div className="flex flex-col gap-1 mt-1">
              {Array.from({ length: rules.picksPerTeam }).map((_, idx) => {
                const pokemon = draftState.team2Picks[idx];
                const pokemonData = pokemon ? POKEMON_DATA.find((p) => p.name === pokemon) : null;
                const members = pokemon ? getMembersForPokemon(pokemon) : [];
                return (
                  <div key={idx} className="flex items-center gap-1 flex-row-reverse">
                    <div
                      className={`relative w-14 h-14 shrink-0 rounded-lg border-2 flex items-center justify-center group/pick overflow-hidden ${pokemon
                        ? 'bg-red-900/30 border-red-600'
                        : 'bg-slate-800/40 border-slate-700 border-dashed'
                        }`}
                      title={pokemon || `Pick ${idx + 1}`}
                    >
                      {pokemonData ? (
                        <img src={pokemonData.image} alt={pokemon} className="w-full h-full object-contain p-1" />
                      ) : (
                        <svg className="w-8 h-8 text-slate-700" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                        </svg>
                      )}
                      {pokemon && (
                        <button
                          onClick={() => handleRemovePick('team2', idx)}
                          className="absolute top-0.5 right-0.5 z-20 flex h-5 w-5 items-center justify-center rounded-full bg-slate-950/90 text-white shadow opacity-100 transition-opacity sm:opacity-0 sm:group-hover/pick:opacity-100"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    {members.length > 0 && (
                      <div className="flex flex-col gap-0.5">
                        {members.map((m) => (
                          <span key={m} className="text-[8px] leading-tight bg-purple-600/40 text-purple-300 rounded px-1 truncate max-w-[50px]">{m}</span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Draft Complete Modal */}
        {draftState.phase === 'complete' && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
            <Card className="bg-slate-800 border-slate-700 p-8 max-w-md text-center">
              <h2 className="text-3xl font-bold text-green-400 mb-4">
                Draft Complete! ✅
              </h2>
              <p className="text-slate-300 mb-2">
                Team 1: {draftState.team1Picks.length} picks, {draftState.team1Bans.length} bans
              </p>
              <p className="text-slate-300 mb-6">
                Team 2: {draftState.team2Picks.length} picks, {draftState.team2Bans.length} bans
              </p>
              <Button onClick={handleReset} className="w-full">
                Start New Draft
              </Button>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
