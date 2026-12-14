// Data Export/Import: CSV, Excel, JSON
import { useState } from 'react';
import ExcelJS from 'exceljs';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Wert für eine Excel-Zelle aufbereiten (ExcelJS kann keine Objekte speichern) */
function toCellValue(value) {
  if (value == null) return '';
  if (value instanceof Date) return value;
  if (typeof value === 'object') return JSON.stringify(value);
  return value;
}

/** ExcelJS-Zellwert in einen einfachen JS-Wert zurückführen */
function fromCellValue(value) {
  if (value == null) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text).join('');
    if ('text' in value) return value.text;
    if ('result' in value) return fromCellValue(value.result);
    if ('error' in value) return '';
    return String(value);
  }
  return value;
}

class DataExporter {
  // Export zu CSV
  static toCSV(data, filename = 'export.csv') {
    if (!Array.isArray(data) || data.length === 0) {
      console.warn('No data to export');
      return;
    }

    const headers = Object.keys(data[0]);
    const rows = data.map(item =>
      headers.map(header => {
        const value = item[header];
        // Escape CSV special chars
        if (typeof value === 'string' && (value.includes(',') || value.includes('"'))) {
          return `"${value.replace(/"/g, '""')}"`;
        }
        return value ?? '';
      })
    );

    const csv = [headers.join(','), ...rows.map(row => row.join(','))].join('\n');
    this.downloadFile(csv, filename, 'text/csv');
  }

  // Export zu Excel
  static async toExcel(data, filename = 'export.xlsx') {
    if (!Array.isArray(data) || data.length === 0) {
      console.warn('No data to export');
      return;
    }

    const headers = Object.keys(data[0]);
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Sheet1');
    worksheet.addRow(headers);
    data.forEach(item => worksheet.addRow(headers.map(header => toCellValue(item[header]))));

    const buffer = await workbook.xlsx.writeBuffer();
    this.downloadFile(buffer, filename, XLSX_MIME);
  }

  // Export zu JSON
  static toJSON(data, filename = 'export.json') {
    const json = JSON.stringify(data, null, 2);
    this.downloadFile(json, filename, 'application/json');
  }

  // Backup (komplett mit Metadaten)
  static createBackup(data, appName = 'BarManager') {
    const backup = {
      metadata: {
        exportDate: new Date().toISOString(),
        appName,
        version: '1.0',
        recordCount: Array.isArray(data) ? data.length : 1
      },
      data
    };

    const json = JSON.stringify(backup, null, 2);
    const timestamp = new Date().toISOString().slice(0, 10);
    this.downloadFile(json, `${appName}_backup_${timestamp}.json`, 'application/json');
  }

  static downloadFile(content, filename, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
}

class DataImporter {
  // Importiere CSV
  static async fromCSV(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const text = e.target.result;
          const lines = text.split('\n');
          const headers = lines[0].split(',').map(h => h.trim());
          
          const data = lines.slice(1)
            .filter(line => line.trim())
            .map(line => {
              const values = this.parseCSVLine(line);
              const obj = {};
              headers.forEach((header, idx) => {
                obj[header] = values[idx]?.trim() || '';
              });
              return obj;
            });

          resolve(data);
        } catch (error) {
          reject(error);
        }
      };
      reader.readAsText(file);
    });
  }

  static parseCSVLine(line) {
    const result = [];
    let current = '';
    let insideQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      const nextChar = line[i + 1];

      if (char === '"') {
        if (insideQuotes && nextChar === '"') {
          current += '"';
          i++;
        } else {
          insideQuotes = !insideQuotes;
        }
      } else if (char === ',' && !insideQuotes) {
        result.push(current);
        current = '';
      } else {
        current += char;
      }
    }

    result.push(current);
    return result;
  }

  // Importiere Excel
  static async fromExcel(file) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await file.arrayBuffer());
    const worksheet = workbook.worksheets[0];
    if (!worksheet) return [];

    const headers = (worksheet.getRow(1).values || []).slice(1).map(h => String(h ?? '').trim());
    const data = [];

    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const values = row.values.slice(1);
      const entry = {};
      headers.forEach((header, idx) => {
        if (header) entry[header] = fromCellValue(values[idx]);
      });
      if (Object.values(entry).some(v => v !== '' && v != null)) data.push(entry);
    });

    return data;
  }

  // Importiere JSON
  static async fromJSON(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const json = JSON.parse(e.target.result);
          // Wenn Backup-Format, extrahiere nur data
          const data = json.data || json;
          resolve(Array.isArray(data) ? data : [data]);
        } catch (error) {
          reject(error);
        }
      };
      reader.readAsText(file);
    });
  }

  // Auto-detect Format basierend auf File-Extension
  static async importFile(file) {
    const extension = file.name.split('.').pop().toLowerCase();

    switch (extension) {
      case 'csv':
        return this.fromCSV(file);
      case 'xlsx':
      case 'xls':
        return this.fromExcel(file);
      case 'json':
        return this.fromJSON(file);
      default:
        throw new Error(`Unsupported file format: ${extension}`);
    }
  }
}

// React Component für Import/Export
export function DataExportImportUI({ data = [], entityName = 'Data' }) {
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);

  const handleExport = async (format) => {
    const filename = `${entityName}_${new Date().toISOString().slice(0, 10)}`;

    switch (format) {
      case 'csv':
        DataExporter.toCSV(data, `${filename}.csv`);
        break;
      case 'excel':
        await DataExporter.toExcel(data, `${filename}.xlsx`);
        break;
      case 'json':
        DataExporter.toJSON(data, `${filename}.json`);
        break;
      case 'backup':
        DataExporter.createBackup(data, entityName);
        break;
    }
  };

  const handleImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImporting(true);
    try {
      const importedData = await DataImporter.importFile(file);
      setImportResult({
        success: true,
        count: importedData.length,
        data: importedData
      });
    } catch (error) {
      setImportResult({
        success: false,
        error: error.message
      });
    } finally {
      setImporting(false);
    }
  };

  return {
    handleExport,
    handleImport,
    importing,
    importResult,
    setImportResult
  };
}

export { DataExporter, DataImporter };