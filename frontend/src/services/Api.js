// src/services/Api.js
const BASE_URL = process.env.REACT_APP_API_URL || "http://localhost:8000";

async function request(method, path, body = null) {
  const opts = { method, headers: { "Content-Type": "application/json" } };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(`${BASE_URL}${path}`, opts);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || "Erro desconhecido");
  }
  return res.json();
}

// Health
export const checkHealth = () =>
  request("GET", "/health/bigquery").catch(() =>
    request("GET", "/health/supabase")
  );

// Dashboard
export const getDashboard = () => request("GET", "/dashboard/summary");

// RedTrack — somente leitura do BigQuery
export const listRedtrack = (limit = 100) => request("GET", `/redtrack?limit=${limit}`);

// Offers
export const createOffer = (row)         => request("POST",   "/offers",                  row);
export const listOffers  = (limit = 200) => request("GET",    `/offers?limit=${limit}`);
export const updateOffer = (id, row)     => request("PUT",    `/offers/${id}`,             row);
export const deleteOffer = (id)          => request("DELETE", `/offers/${id}`);

// Levas
export const createLeva = (row)         => request("POST",   "/levas",                   row);
export const listLevas  = (limit = 200) => request("GET",    `/levas?limit=${limit}`);
export const updateLeva = (id, row)     => request("PUT",    `/levas/${id}`,              row);
export const deleteLeva = (id)          => request("DELETE", `/levas/${id}`);

// Team
export const createTeam = (row)      => request("POST",   "/team",          row);
export const listTeam   = ()         => request("GET",    "/team");
export const updateTeam = (id, row)  => request("PUT",    `/team/${id}`,    row);
export const deleteTeam = (id)       => request("DELETE", `/team/${id}`);

// Fechamentos
export const createFechamento = (table, row)         => request("POST",   `/fechamento/${table}`,                  row);
export const listFechamento   = (table, limit = 200) => request("GET",    `/fechamento/${table}?limit=${limit}`);
export const updateFechamento = (table, id, row)     => request("PUT",    `/fechamento/${table}/${id}`,             row);
export const deleteFechamento = (table, id)          => request("DELETE", `/fechamento/${table}/${id}`);