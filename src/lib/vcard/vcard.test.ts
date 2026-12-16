import { describe, expect, it } from "vitest";
import { contactsToRows, guessMapping, rowToContact } from "./csv";
import { parseVcf, serializeVcf } from "./vcard";
import { getTool } from "@/lib/tools/registry";

const v3 = [
  "BEGIN:VCARD",
  "VERSION:3.0",
  "N:García;Ana;María;Dr.;",
  "FN:Dr. Ana María García",
  "ORG:Acme\\, Inc.;Sales",
  "TITLE:Account manager",
  "EMAIL;TYPE=INTERNET,WORK:ana@acme.example",
  "EMAIL;TYPE=INTERNET,HOME:ana.garcia@example.com",
  "TEL;TYPE=CELL:+34 600 000 001",
  "TEL;TYPE=WORK,VOICE:+34 910 000 002",
  "ADR;TYPE=WORK:;;Calle Mayor 1;Madrid;;28013;Spain",
  "NOTE:Met at the fair.\\nCall in May; ask about pricing.",
  "BDAY:1985-04-12",
  "PHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgG",
  " BQUEBgkICgoJCAkJCgwPDAoLDgsJCQ0RDQ4PEBAREAoMEhMSEBMPEBAQ/8A=",
  "END:VCARD",
].join("\r\n");

const v21 = [
  "BEGIN:VCARD",
  "VERSION:2.1",
  "N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:M=C3=BCller;J=C3=B6rg;;;",
  "FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:J=C3=B6rg M=C3=BCller",
  "TEL;CELL;PREF:+49 170 1234567",
  "TEL;HOME:+49 30 123456",
  "NOTE;ENCODING=QUOTED-PRINTABLE:A long note that is=",
  " wrapped by the=0D=0Aexporter",
  "END:VCARD",
].join("\n");

const apple = [
  "BEGIN:VCARD",
  "VERSION:3.0",
  "FN:Liam O'Brien",
  "N:O'Brien;Liam;;;",
  "item1.TEL:+1 617 555 0100",
  "item1.X-ABLabel:_$!<Mobile>!$_",
  "item2.EMAIL;type=INTERNET:liam@example.com",
  "item2.X-ABLabel:School",
  "END:VCARD",
].join("\n");

describe("parseVcf", () => {
  it("reads names, organization, typed emails, phones and addresses", () => {
    const { contacts, photos } = parseVcf(v3);
    expect(photos).toBe(1);
    const [ana] = contacts;
    expect(ana).toMatchObject({
      fullName: "Dr. Ana María García",
      family: "García",
      given: "Ana",
      middle: "María",
      prefix: "Dr.",
      organization: "Acme, Inc.",
      department: "Sales",
      title: "Account manager",
      birthday: "1985-04-12",
      note: "Met at the fair.\nCall in May; ask about pricing.",
    });
    expect(ana!.emails).toEqual([
      { label: "work", value: "ana@acme.example" },
      { label: "home", value: "ana.garcia@example.com" },
    ]);
    expect(ana!.phones).toEqual([
      { label: "mobile", value: "+34 600 000 001" },
      { label: "work", value: "+34 910 000 002" },
    ]);
    expect(ana!.addresses[0]).toMatchObject({
      label: "work",
      street: "Calle Mayor 1",
      city: "Madrid",
      postalCode: "28013",
      country: "Spain",
    });
  });

  it("decodes vCard 2.1 quoted-printable values and bare types", () => {
    const [jorg] = parseVcf(v21).contacts;
    expect(jorg!.fullName).toBe("Jörg Müller");
    expect(jorg!.family).toBe("Müller");
    expect(jorg!.phones).toEqual([
      { label: "mobile", value: "+49 170 1234567" },
      { label: "home", value: "+49 30 123456" },
    ]);
    expect(jorg!.note).toBe("A long note that is wrapped by the\r\nexporter");
  });

  it("uses Apple custom labels", () => {
    const [liam] = parseVcf(apple).contacts;
    expect(liam!.phones).toEqual([{ label: "mobile", value: "+1 617 555 0100" }]);
    expect(liam!.emails).toEqual([{ label: "school", value: "liam@example.com" }]);
  });

  it("reads several contacts and ignores text outside them", () => {
    expect(parseVcf(`junk\n${v3}\n\n${v21}\n${apple}\n`).contacts).toHaveLength(3);
  });
});

describe("contactsToRows", () => {
  it("writes Google Contacts columns with as many emails and phones as needed", () => {
    const { contacts } = parseVcf(`${v3}\n${v21}`);
    const [header, ana, jorg] = contactsToRows(contacts);
    expect(header).toContain("E-mail 2 - Value");
    expect(header).not.toContain("E-mail 3 - Value");
    const col = (name: string) => header!.indexOf(name);
    expect(ana![col("Organization Name")]).toBe("Acme, Inc.");
    expect(ana![col("Phone 1 - Label")]).toBe("Mobile");
    expect(ana![col("Address 1 - City")]).toBe("Madrid");
    expect(ana![col("Address 1 - Formatted")]).toBe("Calle Mayor 1\n28013 Madrid\nSpain");
    expect(jorg![col("E-mail 1 - Value")]).toBe("");
    expect(jorg![col("Phone 2 - Value")]).toBe("+49 30 123456");
  });
});

describe("guessMapping", () => {
  it.each([
    ["First Name", "given", "", ""],
    ["Last name", "family", "", ""],
    ["Full Name", "fullName", "", ""],
    ["E-mail 2 - Value", "email", "", "2"],
    ["Phone 1 - Label", "label", "", "1"],
    ["Mobile Phone", "phone", "mobile", "mobile"],
    ["Business Phone", "phone", "work", "work"],
    ["E-mail Address", "email", "", "1"],
    ["Work Email", "email", "work", "work"],
    ["Home Street", "street", "home", "home"],
    ["Home City", "city", "home", "home"],
    ["ZIP", "postalCode", "", "1"],
    ["Company", "organization", "", ""],
    ["customer_id", "ignore", "", ""],
  ])("%s -> %s", (header, field, label, slot) => {
    expect(guessMapping(header)).toMatchObject({ field, label, slot });
  });
});

describe("CSV round trip", () => {
  it("turns a Google-style export back into the same contacts", () => {
    const { contacts } = parseVcf(`${v3}\n${apple}`);
    const [header, ...rows] = contactsToRows(contacts);
    const mappings = header!.map(guessMapping);
    const back = rows.map((row) => rowToContact(row, mappings));
    expect(back[0]).toMatchObject({
      given: "Ana",
      family: "García",
      organization: "Acme, Inc.",
      emails: contacts[0]!.emails,
      phones: contacts[0]!.phones,
    });
    expect(back[0]!.addresses[0]).toMatchObject({
      label: "work",
      city: "Madrid",
      street: "Calle Mayor 1",
    });
    expect(back[1]!.emails).toEqual([{ label: "school", value: "liam@example.com" }]);
  });

  it("skips rows without a name, company, email or phone", () => {
    expect(rowToContact(["", "Madrid"], [guessMapping("Name"), guessMapping("City")])).toBeNull();
  });
});

describe("serializeVcf", () => {
  it("writes vCard 3.0 that parses back identically", () => {
    const { contacts } = parseVcf(v3);
    const vcf = serializeVcf(contacts, "3.0");
    expect(vcf).toContain("TEL;TYPE=CELL:+34 600 000 001");
    expect(vcf).toContain("EMAIL;TYPE=INTERNET,WORK:ana@acme.example");
    expect(vcf).toContain("ORG:Acme\\, Inc.;Sales");
    expect(vcf.split("\r\n").every((line) => new TextEncoder().encode(line).length <= 75)).toBe(
      true,
    );
    expect(parseVcf(vcf).contacts[0]).toEqual(contacts[0]);
  });

  it("writes vCard 4.0 types in lower case and folds long notes", () => {
    const contact = { ...parseVcf(v3).contacts[0]!, note: "x".repeat(200) };
    const vcf = serializeVcf([contact], "4.0");
    expect(vcf).toContain("VERSION:4.0");
    expect(vcf).toContain("TEL;TYPE=cell:");
    expect(parseVcf(vcf).contacts[0]!.note).toBe("x".repeat(200));
  });
});

describe("tool page examples", () => {
  it("vcf-to-csv shows real columns and values", () => {
    const { input, output } = getTool("vcf-to-csv")!.example;
    const [header, row] = contactsToRows(parseVcf(input.code).contacts);
    const [shownHeader, shownRow] = output.code.split("\n").map((line) => line.split(","));
    shownHeader!.forEach((name, i) => expect(row![header!.indexOf(name)], name).toBe(shownRow![i]));
  });

  it("csv-to-vcf matches the generated vCard", () => {
    const { input, output } = getTool("csv-to-vcf")!.example;
    const [header, row] = input.code.split("\n").map((line) => line.split(","));
    const contact = rowToContact(row!, header!.map(guessMapping))!;
    expect(serializeVcf([contact], "3.0").trimEnd().replace(/\r\n/g, "\n")).toBe(output.code);
  });
});
