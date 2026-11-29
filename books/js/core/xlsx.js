// 엑셀(.xlsx) 파일 만들기: 외부 프로그램 없이 탭 안에서 만든다 (인터넷이 없어도 된다).
// .xlsx 는 몇 개의 XML 파일을 zip 으로 묶은 것이라, 압축하지 않는(stored) zip 으로 직접 만든다.
// (zip 부분은 "하루 하루 삶의 기록"의 js/core/docx.js 와 같은 방식)
//
// App.xlsx.build({ sheetName, columns: [{ header, width, number }], rows: [[값, ...], ...] }) → Uint8Array
//   number: true 인 열은 숫자처럼 보이는 값("12")을 숫자 칸으로 넣는다 (정렬·계산이 되게)
//   첫 줄(제목 줄)은 굵게·색칠하고, 스크롤해도 보이게 고정하고, 필터 버튼을 단다
App.xlsx = (() => {
    const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    // XML 에 넣을 수 없는 제어 문자는 빼고, 특수 문자는 바꾼다
    const esc = text => String(text)
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    // 0 → A, 25 → Z, 26 → AA
    function colName(index) {
        let name = '';
        for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name;
        return name;
    }

    function cell(ref, value, number, style) {
        const s = style ? ` s="${style}"` : '';
        if (value === null || value === undefined || value === '') return '';
        if (number && /^-?\d+(\.\d+)?$/.test(String(value).trim())) return `<c r="${ref}"${s}><v>${String(value).trim()}</v></c>`;
        return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
    }

    function sheetXml({ columns, rows }) {
        const lastCol = colName(columns.length - 1);
        const header = `<row r="1">${columns.map((c, i) => cell(`${colName(i)}1`, c.header, false, 1)).join('')}</row>`;
        const body = rows.map((row, r) => `<row r="${r + 2}">${columns.map((c, i) => cell(`${colName(i)}${r + 2}`, row[i], c.number, 0)).join('')}</row>`).join('');
        const cols = columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width || 12}" customWidth="1"/>`).join('');
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            + `<dimension ref="A1:${lastCol}${rows.length + 1}"/>`
            + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
            + '<sheetFormatPr defaultRowHeight="18"/>'
            + `<cols>${cols}</cols>`
            + `<sheetData>${header}${body}</sheetData>`
            + `<autoFilter ref="A1:${lastCol}${rows.length + 1}"/>`
            + '</worksheet>';
    }

    // 스타일 0: 보통, 스타일 1: 제목 줄 (굵게, 연한 갈색 바탕)
    const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        + '<fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts>'
        + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
        + '<fill><patternFill patternType="solid"><fgColor rgb="FFF3E4D8"/><bgColor indexed="64"/></patternFill></fill></fills>'
        + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
        + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        + '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
        + '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>'
        + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
        + '</styleSheet>';

    function files(sheet) {
        return {
            '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                + '<Default Extension="xml" ContentType="application/xml"/>'
                + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                + '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
                + '</Types>',
            '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
                + '</Relationships>',
            'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                + `<sheets><sheet name="${esc(sheet.sheetName || 'Sheet1').slice(0, 31)}" sheetId="1" r:id="rId1"/></sheets>`
                + `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${esc(sheet.sheetName || 'Sheet1').slice(0, 31)}'!$A$1:$${colName(sheet.columns.length - 1)}$${sheet.rows.length + 1}</definedName></definedNames>`
                + '</workbook>',
            'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
                + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
                + '</Relationships>',
            'xl/styles.xml': STYLES,
            'xl/worksheets/sheet1.xml': sheetXml(sheet)
        };
    }

    // ---- 압축하지 않는 zip ------------------------------------------------
    const CRC_TABLE = (() => {
        const table = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
            table[n] = c >>> 0;
        }
        return table;
    })();
    function crc32(bytes) {
        let c = 0xFFFFFFFF;
        for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
        return (c ^ 0xFFFFFFFF) >>> 0;
    }

    function zip(entries) {
        const enc = new TextEncoder();
        const parts = [];
        const central = [];
        let offset = 0;
        Object.entries(entries).forEach(([name, text]) => {
            const nameBytes = enc.encode(name);
            const data = enc.encode(text);
            const crc = crc32(data);
            const local = new DataView(new ArrayBuffer(30));
            local.setUint32(0, 0x04034b50, true);
            local.setUint16(4, 20, true);
            local.setUint16(6, 0x0800, true);          // 이름은 UTF-8
            local.setUint16(8, 0, true);               // 압축 안 함
            local.setUint16(12, 0x21, true);           // 날짜 1980-01-01
            local.setUint32(14, crc, true);
            local.setUint32(18, data.length, true);
            local.setUint32(22, data.length, true);
            local.setUint16(26, nameBytes.length, true);
            parts.push(new Uint8Array(local.buffer), nameBytes, data);

            const entry = new DataView(new ArrayBuffer(46));
            entry.setUint32(0, 0x02014b50, true);
            entry.setUint16(4, 20, true);
            entry.setUint16(6, 20, true);
            entry.setUint16(8, 0x0800, true);
            entry.setUint16(14, 0x21, true);
            entry.setUint32(16, crc, true);
            entry.setUint32(20, data.length, true);
            entry.setUint32(24, data.length, true);
            entry.setUint16(28, nameBytes.length, true);
            entry.setUint32(42, offset, true);
            central.push(new Uint8Array(entry.buffer), nameBytes);
            offset += 30 + nameBytes.length + data.length;
        });
        const centralSize = central.reduce((n, p) => n + p.length, 0);
        const end = new DataView(new ArrayBuffer(22));
        end.setUint32(0, 0x06054b50, true);
        end.setUint16(8, Object.keys(entries).length, true);
        end.setUint16(10, Object.keys(entries).length, true);
        end.setUint32(12, centralSize, true);
        end.setUint32(16, offset, true);
        const all = [...parts, ...central, new Uint8Array(end.buffer)];
        const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
        let at = 0;
        all.forEach(p => { out.set(p, at); at += p.length; });
        return out;
    }

    function build(sheet) {
        return zip(files(sheet));
    }

    return { build, MIME };
})();
