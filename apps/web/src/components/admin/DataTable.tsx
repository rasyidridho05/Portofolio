import {
  columnFilteringFeature, createFilteredRowModel, createSortedRowModel, filterFn_includesString, flexRender,
  globalFilteringFeature, rowSortingFeature, sortFn_alphanumeric, sortFn_basic, tableFeatures, useTable, type ColumnDef, type RowData,
} from "@tanstack/react-table";
import { useState } from "react";
import { Input, Select } from "../ui/form";

export const features = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  rowSortingFeature,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  filterFns: { includesString: filterFn_includesString },
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic },
});

export type Columns<T extends RowData> = ColumnDef<typeof features, T, unknown>[];

interface Props<T extends RowData> {
  data: T[];
  columns: Columns<T>;
  searchLabel: string;
  statuses: readonly string[];
}

export function DataTable<T extends RowData>({ data, columns, searchLabel, statuses }: Props<T>) {
  const [status, setStatus] = useState("");
  const table = useTable({ features, columns, data, globalFilterFn: "includesString" }, (state) => state);
  const rows = table.getRowModel().rows;

  return (
    <>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row">
        <Input aria-label={searchLabel} placeholder={searchLabel} value={String(table.state.globalFilter ?? "")} onChange={(e) => table.setGlobalFilter(e.target.value)} />
        <Select
          aria-label="Filter status"
          className="sm:w-48"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            table.getColumn("status")?.setFilterValue(e.target.value || undefined);
          }}
        >
          <option value="">Semua status</option>
          {statuses.map((s) => <option key={s}>{s}</option>)}
        </Select>
      </div>
      <div className="overflow-x-auto rounded-md border border-hairline">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="bg-surface">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => {
                  const sorted = header.column.getIsSorted();
                  const label = flexRender(header.column.columnDef.header, header.getContext());
                  return (
                    <th key={header.id} className="px-3 py-1 font-medium text-secondary" aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}>
                      {header.column.getCanSort() ? (
                        <button type="button" className="min-h-10" onClick={header.column.getToggleSortingHandler()}>
                          {label} {sorted === "asc" ? "↑" : sorted === "desc" ? "↓" : ""}
                        </button>
                      ) : label}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-hairline">
                {row.getAllCells().map((cell) => (
                  <td key={cell.id} className="px-3 py-2">{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                ))}
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={columns.length} className="p-4 text-secondary">Tidak ada data.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
