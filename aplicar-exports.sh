#!/bin/sh
# Só acrescenta "export" a 8 funções/tipos de lib/vendas/handlers.ts (o Comissionamento reaproveita a mesma regra de vendas).
# Rode na raiz do projeto. Pode rodar de novo sem problema.
sed -i -E 's/^interface Filtros /export interface Filtros /; s/^async function vendasDosClosers/export async function vendasDosClosers/; s/^function papelNaVenda/export function papelNaVenda/; s/^const hub = /export const hub = /; s/^const normName = /export const normName = /; s/^function dbErr/export function dbErr/; s/^async function resolveCloser/export async function resolveCloser/; s/^type CloserRef/export type CloserRef/' lib/vendas/handlers.ts
grep -c "^export" lib/vendas/handlers.ts
