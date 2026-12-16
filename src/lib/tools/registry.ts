// Generated: the example shown on each tool page of privatecsv.com, checked by the tests.
export interface ToolDefinition {
  slug: string;
  name: string;
  example: {
    caption: string;
    input: { label: string; code: string };
    output: { label: string; code: string };
  };
}

export const tools: ToolDefinition[] = [
  {
    "slug": "csv-viewer",
    "name": "CSV Viewer",
    "example": {
      "caption": "A customer export, searched for “madrid” and sorted by amount, high to low",
      "input": {
        "label": "customers.csv",
        "code": "name,city,amount\nAna,Madrid,120\nLiam,Boston,9.5\nBen,madrid,35\nKenji,Osaka,1250"
      },
      "output": {
        "label": "customers-filtered.csv",
        "code": "name,city,amount\nAna,Madrid,120\nBen,madrid,35"
      }
    }
  },
  {
    "slug": "split-csv",
    "name": "Split CSV",
    "example": {
      "caption": "A three-row file split with 2 rows per file",
      "input": {
        "label": "contacts.csv",
        "code": "id,name,city\n1,Ana,Lisbon\n2,Ben,Leeds\n3,Chloé,Lyon"
      },
      "output": {
        "label": "contacts-part-1.csv and contacts-part-2.csv",
        "code": "id,name,city\n1,Ana,Lisbon\n2,Ben,Leeds\n\nid,name,city\n3,Chloé,Lyon"
      }
    }
  },
  {
    "slug": "merge-csv-files",
    "name": "Merge CSV",
    "example": {
      "caption": "Two exports with different column orders, merged with the source column",
      "input": {
        "label": "january.csv and february.csv",
        "code": "id,name,email\n1,Ana,ana@example.com\n\nemail,id,name,phone\nben@example.com,2,Ben,555-0102"
      },
      "output": {
        "label": "merged.csv",
        "code": "id,name,email,phone,source_file\n1,Ana,ana@example.com,,january.csv\n2,Ben,ben@example.com,555-0102,february.csv"
      }
    }
  },
  {
    "slug": "csv-validator",
    "name": "CSV Validator",
    "example": {
      "caption": "A file with one extra field and a blank line",
      "input": {
        "label": "products.csv",
        "code": "id,product,price\n1,\"Desk lamp, black\",24.90\n2,Chair,49.00,in stock\n\n3,Shelf,35.00"
      },
      "output": {
        "label": "Validation result",
        "code": "Row 3 - error: Row has 4 fields, expected 3.\nRow 4 - warning: Empty row."
      }
    }
  },
  {
    "slug": "extract-csv-columns",
    "name": "Extract Columns",
    "example": {
      "caption": "Keeping only the name and phone columns of a contact export",
      "input": {
        "label": "contacts.csv",
        "code": "id,name,email,phone,city\n1,Ana Silva,ana@example.com,555-0101,Lisbon\n2,Ben Carter,ben@example.com,,Boston\n3,Chloé Martin,chloe@example.com,555-0103,Lyon"
      },
      "output": {
        "label": "contacts-columns.csv",
        "code": "name,phone\nAna Silva,555-0101\nBen Carter,\nChloé Martin,555-0103"
      }
    }
  },
  {
    "slug": "compare-csv-files",
    "name": "Compare CSV",
    "example": {
      "caption": "Two contact lists compared by whole row",
      "input": {
        "label": "list-a.csv and list-b.csv",
        "code": "id,name\n1,Ana\n2,Ben\n\nid,name\n1,Ana\n3,Cara"
      },
      "output": {
        "label": "only-in-first.csv and only-in-second.csv",
        "code": "id,name\n2,Ben\n\nid,name\n3,Cara"
      }
    }
  },
  {
    "slug": "xml-to-csv",
    "name": "XML to CSV",
    "example": {
      "caption": "Each <book> becomes a row; attributes start with @",
      "input": {
        "label": "catalog.xml",
        "code": "<catalog>\n  <book id=\"b1\">\n    <title>Dune</title>\n    <price currency=\"USD\">9.99</price>\n  </book>\n  <book id=\"b2\">\n    <title>Emma</title>\n    <price currency=\"GBP\">7.50</price>\n  </book>\n</catalog>"
      },
      "output": {
        "label": "catalog.csv",
        "code": "@id,title,price/@currency,price\nb1,Dune,USD,9.99\nb2,Emma,GBP,7.50"
      }
    }
  },
  {
    "slug": "csv-to-xml",
    "name": "CSV to XML",
    "example": {
      "caption": "Header names are made valid and special characters are escaped",
      "input": {
        "label": "people.csv",
        "code": "First Name,Age,Note\nAna,34,Likes <b> & <i>"
      },
      "output": {
        "label": "people.xml",
        "code": "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<rows>\n  <row>\n    <First_Name>Ana</First_Name>\n    <Age>34</Age>\n    <Note>Likes &lt;b&gt; &amp; &lt;i&gt;</Note>\n  </row>\n</rows>"
      }
    }
  },
  {
    "slug": "json-to-csv",
    "name": "JSON to CSV",
    "example": {
      "caption": "Nested objects become dot columns, simple arrays are joined",
      "input": {
        "label": "users.json",
        "code": "{\n  \"data\": [\n    { \"id\": 1, \"name\": \"Ana\", \"address\": { \"city\": \"Lisbon\" }, \"tags\": [\"admin\", \"beta\"] },\n    { \"id\": 2, \"name\": \"Ben\", \"active\": true }\n  ]\n}"
      },
      "output": {
        "label": "users.csv",
        "code": "id,name,address.city,tags,active\n1,Ana,Lisbon,admin; beta,\n2,Ben,,,true"
      }
    }
  },
  {
    "slug": "jsonl-to-csv",
    "name": "JSONL to CSV",
    "example": {
      "caption": "Three log events, one JSON object per line",
      "input": {
        "label": "events.jsonl",
        "code": "{\"ts\":\"2026-12-01T09:00:00Z\",\"level\":\"info\",\"user\":{\"id\":7}}\n{\"ts\":\"2026-12-01T09:00:04Z\",\"level\":\"error\",\"user\":{\"id\":9},\"msg\":\"timeout\"}\n{\"ts\":\"2026-12-01T09:01:10Z\",\"level\":\"info\",\"user\":{\"id\":7}}"
      },
      "output": {
        "label": "events.csv",
        "code": "ts,level,user.id,msg\n2026-12-01T09:00:00Z,info,7,\n2026-12-01T09:00:04Z,error,9,timeout\n2026-12-01T09:01:10Z,info,7,"
      }
    }
  },
  {
    "slug": "json-to-excel",
    "name": "JSON to Excel",
    "example": {
      "caption": "The same JSON as an Excel sheet named Data",
      "input": {
        "label": "users.json",
        "code": "[\n  { \"id\": 1, \"name\": \"Ana\", \"address\": { \"city\": \"Lisbon\" }, \"zip\": \"01200\" },\n  { \"id\": 2, \"name\": \"Ben\", \"active\": true }\n]"
      },
      "output": {
        "label": "users.xlsx (sheet Data)",
        "code": "id | name | address.city | zip   | active\n 1 | Ana  | Lisbon       | 01200 |\n 2 | Ben  |              |       | TRUE"
      }
    }
  },
  {
    "slug": "excel-to-json",
    "name": "Excel to JSON",
    "example": {
      "caption": "A sheet with a header row, converted to an array of objects",
      "input": {
        "label": "orders.xlsx (Sheet1)",
        "code": "Order  | Date       | Total | Paid\nA-1001 | 15/01/2024 | 24.9  | TRUE\nA-1002 | 16/01/2024 | 49    | FALSE"
      },
      "output": {
        "label": "orders.json",
        "code": "[\n  { \"Order\": \"A-1001\", \"Date\": \"2024-01-15\", \"Total\": 24.9, \"Paid\": true },\n  { \"Order\": \"A-1002\", \"Date\": \"2024-01-16\", \"Total\": 49, \"Paid\": false }\n]"
      }
    }
  },
  {
    "slug": "excel-to-csv",
    "name": "Excel to CSV",
    "example": {
      "caption": "Stored values are exported: ISO dates, unformatted numbers, quoted commas",
      "input": {
        "label": "orders.xlsx (Sheet1)",
        "code": "Order  | Date       | Total    | Note\nA-1001 | 15/01/2024 | 1,234.50 | Café, terrasse"
      },
      "output": {
        "label": "orders.csv",
        "code": "Order,Date,Total,Note\nA-1001,2024-01-15,1234.5,\"Café, terrasse\""
      }
    }
  },
  {
    "slug": "csv-to-excel",
    "name": "CSV to Excel",
    "example": {
      "caption": "Values that Excel would alter stay text; plain numbers become numbers",
      "input": {
        "label": "contacts.csv",
        "code": "id,zip,phone,amount,gene\n1,02134,0612345678,24.90,MARCH1\n2,02139,0698765432,1200,SEPT2"
      },
      "output": {
        "label": "contacts.xlsx",
        "code": "id | zip   | phone      | amount | gene\n 1 | 02134 | 0612345678 |   24.9 | MARCH1\n 2 | 02139 | 0698765432 |   1200 | SEPT2"
      }
    }
  },
  {
    "slug": "csv-to-json",
    "name": "CSV to JSON",
    "example": {
      "caption": "JSON Lines output with nesting on; 02134 keeps its leading zero as a string",
      "input": {
        "label": "users.csv",
        "code": "id,name,zip,active,address.city\n1,Ana,02134,true,Lisbon\n2,Ben,02139,false,Paris"
      },
      "output": {
        "label": "users.jsonl",
        "code": "{\"id\":1,\"name\":\"Ana\",\"zip\":\"02134\",\"active\":true,\"address\":{\"city\":\"Lisbon\"}}\n{\"id\":2,\"name\":\"Ben\",\"zip\":\"02139\",\"active\":false,\"address\":{\"city\":\"Paris\"}}"
      }
    }
  },
  {
    "slug": "csv-to-pdf",
    "name": "CSV to PDF",
    "example": {
      "caption": "A three-column CSV turned into a one-page PDF with a title",
      "input": {
        "label": "customers.csv",
        "code": "name,city,amount\nAna,Madrid,120\nLiam,Boston,9.5\nZoë,Lyon,820"
      },
      "output": {
        "label": "customers.pdf (text of page 1)",
        "code": "Customers\nname | city | amount\nAna | Madrid | 120\nLiam | Boston | 9.5\nZoë | Lyon | 820\nPage 1 of 1"
      }
    }
  },
  {
    "slug": "pdf-to-csv",
    "name": "PDF to CSV",
    "example": {
      "caption": "A two-page bank statement PDF (the sample file) turned into one CSV table",
      "input": {
        "label": "bank-statement.pdf (text of page 1)",
        "code": "Riverside Community Bank        Account ending 4821\nDate        Description                        Debit    Credit   Balance\n11/03/2026  Opening deposit - Client invoice 1042       2,500.00  3,742.18\n11/04/2026  Cafe Ole                            6.75              3,735.43\n11/07/2026  AMAZON MARKETPLACE PMTS AMZN.COM/BILL WA   84.99    2,450.44\n            Order 113-5550192-8841\nPage 1 of 2"
      },
      "output": {
        "label": "bank-statement.csv (first rows)",
        "code": "Date,Description,Debit,Credit,Balance\n11/03/2026,Opening deposit - Client invoice 1042,,\"2,500.00\",\"3,742.18\"\n11/04/2026,Cafe Ole,6.75,,\"3,735.43\"\n11/05/2026,Check 2031 - Office rent,\"1,200.00\",,\"2,535.43\"\n11/07/2026,AMAZON MARKETPLACE PMTS AMZN.COM/BILL WA Order 113-5550192-8841,84.99,,\"2,450.44\""
      }
    }
  },
  {
    "slug": "vcf-to-csv",
    "name": "VCF to CSV",
    "example": {
      "caption": "One vCard 3.0 contact with two phones, as a CSV row (some columns left out)",
      "input": {
        "label": "contacts.vcf",
        "code": "BEGIN:VCARD\nVERSION:3.0\nN:García;Ana;;;\nFN:Ana García\nORG:Acme\nEMAIL;TYPE=INTERNET,WORK:ana@acme.example\nTEL;TYPE=CELL:+34 600 000 001\nTEL;TYPE=WORK:+34 910 000 002\nEND:VCARD"
      },
      "output": {
        "label": "contacts.csv",
        "code": "Full Name,First Name,Last Name,Organization Name,E-mail 1 - Label,E-mail 1 - Value,Phone 1 - Label,Phone 1 - Value,Phone 2 - Label,Phone 2 - Value\nAna García,Ana,García,Acme,Work,ana@acme.example,Mobile,+34 600 000 001,Work,+34 910 000 002"
      }
    }
  },
  {
    "slug": "csv-to-vcf",
    "name": "CSV to VCF",
    "example": {
      "caption": "A contacts CSV row as a vCard 3.0 contact",
      "input": {
        "label": "contacts.csv",
        "code": "First Name,Last Name,Company,Mobile Phone,Work Email\nAna,García,Acme,+34 600 000 001,ana@acme.example"
      },
      "output": {
        "label": "contacts.vcf",
        "code": "BEGIN:VCARD\nVERSION:3.0\nN:García;Ana;;;\nFN:Ana García\nORG:Acme\nEMAIL;TYPE=INTERNET,WORK:ana@acme.example\nTEL;TYPE=CELL:+34 600 000 001\nEND:VCARD"
      }
    }
  },
  {
    "slug": "csv-to-qbo",
    "name": "CSV to QBO",
    "example": {
      "caption": "Two statement rows and the transactions they become in the .qbo file (header left out)",
      "input": {
        "label": "statement.csv",
        "code": "Date,Description,Debit,Credit\n11/03/2026,Client payment - Smith & Co,,\"1,750.00\"\n11/05/2026,Office rent,\"1,200.00\","
      },
      "output": {
        "label": "statement.qbo",
        "code": "<STMTTRN>\n<TRNTYPE>CREDIT\n<DTPOSTED>20261103120000\n<TRNAMT>1750.00\n<FITID>20261103995DB21B\n<NAME>Client payment - Smith &amp; Co\n</STMTTRN>\n<STMTTRN>\n<TRNTYPE>DEBIT\n<DTPOSTED>20261105120000\n<TRNAMT>-1200.00\n<FITID>202611054AB7FE5C\n<NAME>Office rent\n</STMTTRN>"
      }
    }
  },
  {
    "slug": "qbo-to-csv",
    "name": "QBO to CSV",
    "example": {
      "caption": "Two transactions from a .qbo file as CSV rows",
      "input": {
        "label": "statement.qbo",
        "code": "<STMTTRN>\n<TRNTYPE>CREDIT\n<DTPOSTED>20261103120000\n<TRNAMT>1750.00\n<FITID>A1\n<NAME>Client payment - Smith &amp; Co\n</STMTTRN>\n<STMTTRN>\n<TRNTYPE>CHECK\n<DTPOSTED>20261105120000\n<TRNAMT>-1200.00\n<FITID>A2\n<CHECKNUM>2031\n<NAME>Office rent\n</STMTTRN>"
      },
      "output": {
        "label": "statement.csv",
        "code": "Date,Description,Amount,Memo,Type,Check Number,Transaction ID\n2026-11-03,Client payment - Smith & Co,1750.00,,CREDIT,,A1\n2026-11-05,Office rent,-1200.00,,CHECK,2031,A2"
      }
    }
  },
  {
    "slug": "csv-to-iif",
    "name": "CSV to IIF",
    "example": {
      "caption": "Two statement rows as IIF transactions (columns separated by tabs)",
      "input": {
        "label": "statement.csv",
        "code": "Date,Description,Amount\n11/03/2026,Client payment,1750.00\n11/05/2026,Office rent,-1200.00"
      },
      "output": {
        "label": "statement.iif",
        "code": "!TRNS\tTRNSTYPE\tDATE\tACCNT\tNAME\tAMOUNT\tDOCNUM\tMEMO\n!SPL\tTRNSTYPE\tDATE\tACCNT\tNAME\tAMOUNT\tDOCNUM\tMEMO\n!ENDTRNS\nTRNS\tDEPOSIT\t11/03/2026\tChecking\t\t1750.00\t\tClient payment\nSPL\tDEPOSIT\t11/03/2026\tUncategorized Income\t\t-1750.00\t\tClient payment\nENDTRNS\nTRNS\tCHECK\t11/05/2026\tChecking\t\t-1200.00\t\tOffice rent\nSPL\tCHECK\t11/05/2026\tUncategorized Expenses\t\t1200.00\t\tOffice rent\nENDTRNS"
      }
    }
  },
  {
    "slug": "iif-to-csv",
    "name": "IIF to CSV",
    "example": {
      "caption": "A deposit with two splits as CSV rows",
      "input": {
        "label": "deposit.iif",
        "code": "!TRNS\tTRNSTYPE\tDATE\tACCNT\tAMOUNT\n!SPL\tTRNSTYPE\tDATE\tACCNT\tAMOUNT\n!ENDTRNS\nTRNS\tDEPOSIT\t11/04/2026\tChecking\t100.00\nSPL\tDEPOSIT\t11/04/2026\tSales\t-60.00\nSPL\tDEPOSIT\t11/04/2026\tServices\t-40.00\nENDTRNS"
      },
      "output": {
        "label": "deposit.csv",
        "code": "Record,Transaction,TRNSTYPE,DATE,ACCNT,AMOUNT\nTRNS,1,DEPOSIT,11/04/2026,Checking,100.00\nSPL,1,DEPOSIT,11/04/2026,Sales,-60.00\nSPL,1,DEPOSIT,11/04/2026,Services,-40.00"
      }
    }
  },
  {
    "slug": "csv-to-qif",
    "name": "CSV to QIF",
    "example": {
      "caption": "Two statement rows as QIF transactions",
      "input": {
        "label": "statement.csv",
        "code": "Date,Description,Amount,Category\n11/03/2026,Client payment,1750.00,Income:Sales\n11/05/2026,Office rent,-1200.00,Rent"
      },
      "output": {
        "label": "statement.qif",
        "code": "!Type:Bank\nD11/03/2026\nT1750.00\nPClient payment\nLIncome:Sales\n^\nD11/05/2026\nT-1200.00\nPOffice rent\nLRent\n^"
      }
    }
  },
  {
    "slug": "qif-to-csv",
    "name": "QIF to CSV",
    "example": {
      "caption": "Two QIF transactions as CSV rows",
      "input": {
        "label": "statement.qif",
        "code": "!Type:Bank\nD11/ 3'26\nT1,750.00\nPClient payment\nLIncome:Sales\n^\nD11/ 5'26\nT-1,200.00\nN2031\nPOffice rent\nLRent\nCX\n^"
      },
      "output": {
        "label": "statement.csv",
        "code": "Date,Payee,Amount,Category,Memo,Check Number,Cleared\n2026-11-03,Client payment,1750.00,Income:Sales,,,\n2026-11-05,Office rent,-1200.00,Rent,,2031,X"
      }
    }
  },
  {
    "slug": "kml-to-csv",
    "name": "KML to CSV",
    "example": {
      "caption": "Two placemarks as CSV rows",
      "input": {
        "label": "places.kml",
        "code": "<Placemark>\n  <name>Museo del Prado</name>\n  <ExtendedData><Data name=\"Category\"><value>Museum</value></Data></ExtendedData>\n  <Point><coordinates>-3.6921,40.4138</coordinates></Point>\n</Placemark>\n<Placemark>\n  <name>Hotel</name>\n  <description>Calle de Atocha 10</description>\n  <Point><coordinates>-3.7003,40.4128</coordinates></Point>\n</Placemark>"
      },
      "output": {
        "label": "places.csv",
        "code": "Name,Description,Latitude,Longitude,Category\nMuseo del Prado,,40.4138,-3.6921,Museum\nHotel,Calle de Atocha 10,40.4128,-3.7003,"
      }
    }
  },
  {
    "slug": "csv-to-kml",
    "name": "CSV to KML",
    "example": {
      "caption": "A CSV row as a KML placemark",
      "input": {
        "label": "stores.csv",
        "code": "Store,Latitude,Longitude,Phone\nMadrid Centro,40.4168,-3.7038,+34 910 000 001"
      },
      "output": {
        "label": "stores.kml",
        "code": "<Placemark>\n  <name>Madrid Centro</name>\n  <ExtendedData>\n    <Data name=\"Phone\"><value>+34 910 000 001</value></Data>\n  </ExtendedData>\n  <Point><coordinates>-3.7038,40.4168</coordinates></Point>\n</Placemark>"
      }
    }
  },
  {
    "slug": "ics-to-csv",
    "name": "ICS to CSV",
    "example": {
      "caption": "A calendar event as a CSV row (UTC times kept, some columns left out)",
      "input": {
        "label": "calendar.ics",
        "code": "BEGIN:VEVENT\nDTSTART:20261203T090000Z\nDTEND:20261203T100000Z\nSUMMARY:Weekly sync\\, product\nLOCATION:Room 4\nUID:sync-001@example.com\nEND:VEVENT"
      },
      "output": {
        "label": "calendar.csv",
        "code": "Subject,Start Date,Start Time,End Date,End Time,All Day Event,Time Zone,Location,Description,UID\n\"Weekly sync, product\",2026-12-03,09:00,2026-12-03,10:00,False,UTC,Room 4,,sync-001@example.com"
      }
    }
  },
  {
    "slug": "csv-to-ics",
    "name": "CSV to ICS",
    "example": {
      "caption": "A CSV row as an iCalendar event (UID and DTSTAMP left out)",
      "input": {
        "label": "events.csv",
        "code": "Subject,Start Date,Start Time,End Time,Location\nProject kick-off,12/01/2026,9:00 AM,10:30 AM,Room 4"
      },
      "output": {
        "label": "events.ics",
        "code": "BEGIN:VEVENT\nDTSTART:20261201T090000\nDTEND:20261201T103000\nSUMMARY:Project kick-off\nLOCATION:Room 4\nEND:VEVENT"
      }
    }
  },
  {
    "slug": "parquet-to-csv",
    "name": "Parquet to CSV",
    "example": {
      "caption": "A Parquet file with typed columns, as CSV",
      "input": {
        "label": "sales.parquet",
        "code": "Schema: order_id INT32, order_date TIMESTAMP, product STRING, units INT32, unit_price DOUBLE\nRows: 2, Snappy compression"
      },
      "output": {
        "label": "sales.csv",
        "code": "order_id,order_date,product,units,unit_price\n1001,2024-01-08,Desk lamp,12,24.9\n1002,2024-01-19,Office chair,3,149"
      }
    }
  },
  {
    "slug": "csv-to-parquet",
    "name": "CSV to Parquet",
    "example": {
      "caption": "A CSV and the column types of the Parquet file it becomes",
      "input": {
        "label": "sales.csv",
        "code": "order_id,zip,order_date,total,shipped\n1001,02134,2024-01-08,298.8,true\n1002,10001,2024-01-19,447,false"
      },
      "output": {
        "label": "sales.parquet (schema)",
        "code": "order_id: INT32\nzip: STRING\norder_date: TIMESTAMP\ntotal: DOUBLE\nshipped: BOOLEAN"
      }
    }
  },
  {
    "slug": "parquet-viewer",
    "name": "Parquet Viewer",
    "example": {
      "caption": "A Parquet file opened as a searchable table",
      "input": {
        "label": "sales.parquet",
        "code": "Schema: order_id INT32, order_date TIMESTAMP, product STRING, units INT32, unit_price DOUBLE\nSnappy compression, 1 row group"
      },
      "output": {
        "label": "Table view (sorted by unit_price, descending)",
        "code": "order_id | order_date | product      | units | unit_price\n1002     | 2024-01-19 | Office chair | 3     | 149\n1001     | 2024-01-08 | Desk lamp    | 12    | 24.9"
      }
    }
  },
  {
    "slug": "txt-to-csv",
    "name": "TXT to CSV",
    "example": {
      "caption": "A fixed-width report and the CSV it becomes",
      "input": {
        "label": "report.txt",
        "code": "SKU       Product                     Qty\n--------  --------------------------  ----\nA-1001    Steel water bottle 750 ml    120\nB-2002    Fountain pen"
      },
      "output": {
        "label": "report.csv",
        "code": "SKU,Product,Qty\nA-1001,Steel water bottle 750 ml,120\nB-2002,Fountain pen,"
      }
    }
  },
  {
    "slug": "csv-to-txt",
    "name": "CSV to TXT",
    "example": {
      "caption": "A CSV file as aligned text columns",
      "input": {
        "label": "customers.csv",
        "code": "name,age,city\nAna García,34,Madrid\nLiam,28,New York"
      },
      "output": {
        "label": "customers.txt",
        "code": "name        age  city\n----------  ---  --------\nAna García  34   Madrid\nLiam        28   New York"
      }
    }
  },
  {
    "slug": "column-to-comma-separated-list",
    "name": "Column to Comma List",
    "example": {
      "caption": "A column pasted from Excel as a quoted SQL IN list, duplicates removed",
      "input": {
        "label": "column",
        "code": "1001\n1002\n1003\n1002\nO'Brien"
      },
      "output": {
        "label": "list",
        "code": "('1001', '1002', '1003', 'O''Brien')"
      }
    }
  },
  {
    "slug": "tsv-to-csv",
    "name": "TSV to CSV",
    "example": {
      "caption": "A TSV row whose value contains a comma and quotes",
      "input": {
        "label": "export.tsv (tabs between values)",
        "code": "name\tcity\tnote\nAna\tMadrid\tSays \"hi\", often"
      },
      "output": {
        "label": "export.csv",
        "code": "name,city,note\nAna,Madrid,\"Says \"\"hi\"\", often\""
      }
    }
  },
  {
    "slug": "csv-to-tsv",
    "name": "CSV to TSV",
    "example": {
      "caption": "A quoted CSV value with a comma becomes a plain TSV value",
      "input": {
        "label": "customers.csv",
        "code": "name,city,amount\nAna,\"Madrid, Spain\",120"
      },
      "output": {
        "label": "customers.tsv (tabs between values)",
        "code": "name\tcity\tamount\nAna\tMadrid, Spain\t120"
      }
    }
  },
  {
    "slug": "csv-to-markdown",
    "name": "CSV to Markdown",
    "example": {
      "caption": "Three rows with a price column, right-aligned",
      "input": {
        "label": "prices.csv",
        "code": "Product,Price\nDesk lamp,24.90\nOffice chair,149.00"
      },
      "output": {
        "label": "prices.md",
        "code": "| Product      |  Price |\n| ------------ | -----: |\n| Desk lamp    |  24.90 |\n| Office chair | 149.00 |"
      }
    }
  },
  {
    "slug": "markdown-to-csv",
    "name": "Markdown to CSV",
    "example": {
      "caption": "A table with formatting and an escaped pipe",
      "input": {
        "label": "README.md",
        "code": "| Name | Role |\n| --- | --- |\n| **Ana** | Lead \\| backend |\n| [Ben](https://example.com) | `ops` |"
      },
      "output": {
        "label": "README.csv",
        "code": "Name,Role\nAna,Lead | backend\nBen,ops"
      }
    }
  },
  {
    "slug": "html-table-to-csv",
    "name": "HTML Table to CSV",
    "example": {
      "caption": "A table with a merged header cell",
      "input": {
        "label": "page.html",
        "code": "<table>\n  <tr><th rowspan=\"2\">Store</th><th colspan=\"2\">Hours</th></tr>\n  <tr><th>Opens</th><th>Closes</th></tr>\n  <tr><td>Madrid</td><td>09:00</td><td>20:00</td></tr>\n</table>"
      },
      "output": {
        "label": "page.csv",
        "code": "Store,Hours,\n,Opens,Closes\nMadrid,09:00,20:00"
      }
    }
  },
  {
    "slug": "csv-to-html",
    "name": "CSV to HTML",
    "example": {
      "caption": "Two rows as an HTML table (table markup only)",
      "input": {
        "label": "team.csv",
        "code": "Name,Role\nAna,Lead\nBen,Ops & support"
      },
      "output": {
        "label": "team.html",
        "code": "<table>\n  <thead>\n    <tr>\n      <th scope=\"col\">Name</th>\n      <th scope=\"col\">Role</th>\n    </tr>\n  </thead>\n  <tbody>\n    <tr>\n      <td>Ana</td>\n      <td>Lead</td>\n    </tr>\n    <tr>\n      <td>Ben</td>\n      <td>Ops &amp; support</td>\n    </tr>\n  </tbody>\n</table>"
      }
    }
  },
  {
    "slug": "merge-excel-files",
    "name": "Merge Excel Files",
    "example": {
      "caption": "Two monthly workbooks stacked into one sheet, columns matched by name",
      "input": {
        "label": "january.xlsx + february.xlsx",
        "code": "january.xlsx\nOrder,Region,Total\nSO-1,North,120\nSO-2,South,80.5\n\nfebruary.xlsx\nRegion,Order,Total,Discount\nEast,SO-3,42,5"
      },
      "output": {
        "label": "merged.xlsx",
        "code": "Order,Region,Total,Discount,source_file\nSO-1,North,120,,january.xlsx\nSO-2,South,80.5,,january.xlsx\nSO-3,East,42,5,february.xlsx"
      }
    }
  },
  {
    "slug": "xls-to-csv",
    "name": "XLS to CSV",
    "example": {
      "caption": "An .xls invoice sheet as CSV",
      "input": {
        "label": "sales.xls",
        "code": "Sheet “Invoices”\nInvoice    Date        Customer         Amount   Paid\nINV-1001   04/03/2024  Acme Corp        1250     TRUE\nINV-1002   11/03/2024  Müller GmbH      980.5    FALSE"
      },
      "output": {
        "label": "sales.csv",
        "code": "Invoice,Date,Customer,Amount,Paid\nINV-1001,2024-03-04,Acme Corp,1250,TRUE\nINV-1002,2024-03-11,Müller GmbH,980.5,FALSE"
      }
    }
  },
  {
    "slug": "numbers-to-excel",
    "name": "Numbers to Excel",
    "example": {
      "caption": "A Numbers table converted to CSV (the Excel file holds the same cells)",
      "input": {
        "label": "budget.numbers",
        "code": "Sheet “November”\nCategory    Planned   Spent    Notes\nRent        1200      1200     Paid on the 1st\nGroceries   450       512.4    Café, bakery included"
      },
      "output": {
        "label": "budget.csv",
        "code": "Category,Planned,Spent,Notes\nRent,1200,1200,Paid on the 1st\nGroceries,450,512.4,\"Café, bakery included\""
      }
    }
  },
  {
    "slug": "numbers-to-csv",
    "name": "Numbers to CSV",
    "example": {
      "caption": "The first rows of a Numbers sheet as CSV",
      "input": {
        "label": "budget.numbers",
        "code": "Sheet “November”\nCategory    Planned   Spent    Notes\nRent        1200      1200     Paid on the 1st\nGroceries   450       512.4    Café, bakery included"
      },
      "output": {
        "label": "budget.csv",
        "code": "Category,Planned,Spent,Notes\nRent,1200,1200,Paid on the 1st\nGroceries,450,512.4,\"Café, bakery included\""
      }
    }
  },
  {
    "slug": "excel-to-xml",
    "name": "Excel to XML",
    "example": {
      "caption": "Stored values, ISO dates and valid tag names",
      "input": {
        "label": "products.xlsx (Sheet1)",
        "code": "SKU    | Unit Price | In stock | Added\nLMP-01 | 24.90 €    | TRUE     | 15/01/2024"
      },
      "output": {
        "label": "products.xml",
        "code": "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<rows>\n  <row>\n    <SKU>LMP-01</SKU>\n    <Unit_Price>24.9</Unit_Price>\n    <In_stock>true</In_stock>\n    <Added>2024-01-15</Added>\n  </row>\n</rows>"
      }
    }
  },
  {
    "slug": "xml-to-excel",
    "name": "XML to Excel",
    "example": {
      "caption": "Each <order> becomes a row; attributes become @ columns",
      "input": {
        "label": "orders.xml",
        "code": "<orders>\n  <order id=\"1001\">\n    <customer>Ana</customer>\n    <total currency=\"EUR\">24.90</total>\n  </order>\n  <order id=\"1002\">\n    <customer>Ben</customer>\n    <total currency=\"EUR\">1200</total>\n  </order>\n</orders>"
      },
      "output": {
        "label": "orders.xlsx",
        "code": "@id  | customer | total/@currency | total\n1001 | Ana      | EUR             | 24.9\n1002 | Ben      | EUR             | 1200"
      }
    }
  },
  {
    "slug": "json-formatter",
    "name": "JSON Formatter",
    "example": {
      "caption": "A minified API response, formatted with 2 spaces",
      "input": {
        "label": "response.json",
        "code": "{\"id\":7,\"name\":\"Ana\",\"tags\":[\"vip\"]}"
      },
      "output": {
        "label": "formatted.json",
        "code": "{\n  \"id\": 7,\n  \"name\": \"Ana\",\n  \"tags\": [\n    \"vip\"\n  ]\n}"
      }
    }
  },
  {
    "slug": "compare-json",
    "name": "Compare JSON",
    "example": {
      "caption": "Two versions of a customer record; key order differs but does not count",
      "input": {
        "label": "a.json and b.json",
        "code": "A: {\"id\":7,\"name\":\"Ana\",\"tags\":[\"vip\",\"news\"]}\nB: {\"name\":\"Ana M.\",\"id\":7,\"tags\":[\"vip\"],\"plan\":\"pro\"}"
      },
      "output": {
        "label": "differences",
        "code": "$.name     Changed  \"Ana\" → \"Ana M.\"\n$.tags[1]  Removed  \"news\"\n$.plan     Added    \"pro\""
      }
    }
  },
  {
    "slug": "json-unescape",
    "name": "JSON Unescape",
    "example": {
      "caption": "A JSON payload stored as an escaped string in a log line",
      "input": {
        "label": "escaped",
        "code": "\"{\\\"name\\\":\\\"Ana\\\",\\\"city\\\":\\\"M\\u00e1laga\\\"}\""
      },
      "output": {
        "label": "unescaped",
        "code": "{\n  \"name\": \"Ana\",\n  \"city\": \"Málaga\"\n}"
      }
    }
  },
  {
    "slug": "yaml-to-json",
    "name": "YAML to JSON",
    "example": {
      "caption": "A small service config",
      "input": {
        "label": "config.yaml",
        "code": "service:\n  name: api\n  ports: [80, 443]\n  zip: '02139'"
      },
      "output": {
        "label": "config.json",
        "code": "{\n  \"service\": {\n    \"name\": \"api\",\n    \"ports\": [\n      80,\n      443\n    ],\n    \"zip\": \"02139\"\n  }\n}"
      }
    }
  },
  {
    "slug": "xml-to-json",
    "name": "XML to JSON",
    "example": {
      "caption": "An order with attributes and a repeated element",
      "input": {
        "label": "order.xml",
        "code": "<order id=\"7\">\n  <item>Lamp</item>\n  <item>Mug</item>\n  <total currency=\"EUR\">24.90</total>\n</order>"
      },
      "output": {
        "label": "order.json",
        "code": "{\n  \"order\": {\n    \"@id\": 7,\n    \"item\": [\n      \"Lamp\",\n      \"Mug\"\n    ],\n    \"total\": {\n      \"@currency\": \"EUR\",\n      \"#text\": 24.9\n    }\n  }\n}"
      }
    }
  },
  {
    "slug": "csv-formatter",
    "name": "CSV Formatter",
    "example": {
      "caption": "Quotes added around every field, accents converted to ASCII",
      "input": {
        "label": "contacts.csv",
        "code": "name,city,note\nJosé,Málaga,Says \"hi\""
      },
      "output": {
        "label": "contacts-formatted.csv",
        "code": "\"name\",\"city\",\"note\"\n\"Jose\",\"Malaga\",\"Says \"\"hi\"\"\""
      }
    }
  },
  {
    "slug": "csv-generator",
    "name": "CSV Generator",
    "example": {
      "caption": "Four columns, three rows (values differ each time you click New random values)",
      "input": {
        "label": "columns",
        "code": "id: Row number\nname: Full name\nemail: Email\namount: Price"
      },
      "output": {
        "label": "test-data.csv",
        "code": "id,name,email,amount\n1,Ana Garcia,ana.garcia42@example.com,24.90\n2,Liam Tanaka,liam.tanaka7@example.com,312.05\n3,Sofia Weber,sofia.weber88@example.com,8.40"
      }
    }
  },
  {
    "slug": "compress-csv",
    "name": "CSV Compressor",
    "example": {
      "caption": "A 48 MB export compressed to ZIP",
      "input": {
        "label": "orders.csv",
        "code": "48.2 MB, 410,000 rows"
      },
      "output": {
        "label": "orders.zip",
        "code": "5.1 MB (89% smaller)"
      }
    }
  },
  {
    "slug": "kmz-to-csv",
    "name": "KMZ to CSV",
    "example": {
      "caption": "Two placemarks from a Google My Maps export",
      "input": {
        "label": "stores.kmz",
        "code": "doc.kml: 2 placemarks in the folder Stores"
      },
      "output": {
        "label": "stores.csv",
        "code": "Name,Description,Latitude,Longitude,Folder\nMadrid Centro,Open 9-21,40.4168,-3.7038,Stores\nLyon Part-Dieu,,45.7605,4.8597,Stores"
      }
    }
  }
];

export function getTool(slug: string): ToolDefinition | undefined {
  return tools.find((tool) => tool.slug === slug);
}
