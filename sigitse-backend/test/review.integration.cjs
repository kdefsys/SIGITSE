// Run only against an explicitly isolated, migrated test database.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { NestFactory } = require('@nestjs/core');
const { ValidationPipe } = require('@nestjs/common');
const request = require('supertest');
const bcrypt = require('bcrypt');
const { AppModule } = require('../dist/app.module');
const { PrismaService } = require('../dist/prisma/prisma.service');
const { ItseService } = require('../dist/itse/itse.service');

if (!process.env.DATABASE_URL?.includes('/sigitse_regression')) {
  throw new Error(
    'Use a dedicated database whose name starts with sigitse_regression.',
  );
}
process.env.JWT_SECRET =
  'isolated-integration-test-secret-at-least-32-characters';

test('review reasons survive HTTP reload and subsequent approval; invalid writes are atomic', async () => {
  const app = await NestFactory.create(AppModule, { logger: ['error'] });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();
  const db = app.get(PrismaService);
  const service = app.get(ItseService);
  const users = [];
  let caseId;
  try {
    const { RISK_CRITERIA_BY_FUNCTION } = require('../dist/itse/risk-declaration');
    const validRiskDeclaration = {
      version: 'ANITSE_20250528_200',
      criteria: Object.fromEntries(
        Object.values(RISK_CRITERIA_BY_FUNCTION)
          .flat()
          .map((code) => [code, 'NO_CORRESPONDE']),
      ),
      additionalFactors: { glpOrFuel: false, boiler: false },
      declarationAccepted: true,
    };

    const password = 'isolated-test-password';
    const hash = await bcrypt.hash(password, 4);
    const roles = [
      'ADMINISTRADO',
      'INSPECTOR',
      'ADMIN',
      'ADMINISTRADO',
      'ADMINISTRADO',
    ];
    for (let index = 0; index < roles.length; index += 1) {
      const role = roles[index];
      users.push(
        await db.user.create({
          data: {
            email: `review-${crypto.randomUUID()}@example.test`,
            name: index === 0 ? 'Initial Applicant' : role,
            role,
            password: hash,
            documentType: 'DNI',
            documentNumber: `8765432${index}`,
            address: 'Av. Prueba 123, Miraflores',
            phone: '+51999222333',
            phoneCountry: 'PE',
          },
        }),
      );
    }
    const tokens = [];
    for (const user of users) {
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: user.email, password })
        .expect(200);
      tokens.push(res.body.token.access_token);
    }
    const owner = tokens[0],
      inspector = tokens[1],
      admin = tokens[2],
      stranger = tokens[3];
    const funcionario = tokens[4];
    const api = request(app.getHttpServer());
    // Existing sessions use the role currently stored in the database.
    await api
      .patch(`/admin/users/${users[4].id}/role`)
      .auth(admin, { type: 'bearer' })
      .send({ role: 'FUNCIONARIO' })
      .expect(200);
    await api.get('/admin/users').auth(admin, { type: 'bearer' }).expect(200);
    for (const token of [admin, funcionario, inspector, owner]) {
      await api.get('/users/me').auth(token, { type: 'bearer' }).expect(200);
    }
    for (const token of [funcionario, inspector, owner]) {
      await api.get('/admin/users').auth(token, { type: 'bearer' }).expect(403);
      await api
        .patch(`/admin/users/${users[0].id}/role`)
        .auth(token, { type: 'bearer' })
        .send({ role: 'ADMIN' })
        .expect(403);
    }
    await api
      .post('/auth/register')
      .send({
        name: 'Forged',
        email: 'forged@example.test',
        password,
        role: 'FUNCIONARIO',
      })
      .expect(400);
    for (const token of [admin, inspector, funcionario]) {
      await api
        .post('/itse')
        .auth(token, { type: 'bearer' })
        .send({ title: 'Forbidden', description: 'Forbidden' })
        .expect(403);
    }
    const draftData = {
      applicationCase: 'NO_REQUIERE_LICENCIA',
      establishmentFunctions: ['COMERCIO', 'ALMACEN'],
      title: 'Regression test',
      description: 'Synthetic data only',
      applicantCondition: 'PROPIETARIO',
      establishmentBusinessName: 'Titular inicial',
      establishmentRuc: '00123456789',
      establishmentAddress: 'Av. Initial 456',
      establishmentReference: 'Frente al parque',
      establishmentLocality: 'Urbanización Maranga',
      establishmentDistrict: 'San Miguel',
      establishmentActivity: 'Venta de abarrotes',
      establishmentOpeningHours: 'Lunes a sábado, 08:00 a 20:00',
      establishmentArea: 85.75,
      establishmentFloorCount: 3,
      establishmentOperatingFloors: 'Sótano, 1, 2',
      establishmentRiskDeclaration: validRiskDeclaration,
    };
    const created = await api
      .post('/itse/drafts')
      .auth(owner, { type: 'bearer' })
      .send(draftData)
      .expect(201);
    caseId = created.body.id;
    assert.equal(created.body.status, 'BORRADOR');
    assert.equal(created.body.dueAt, null);
    const reloaded = await api
      .get(`/itse/${caseId}`)
      .auth(owner, { type: 'bearer' })
      .expect(200);
    for (const [field, value] of Object.entries(draftData)) {
      assert.deepEqual(reloaded.body[field], value, `First save must retain ${field}`);
    }
    assert.equal(reloaded.body.applicantName, 'Initial Applicant');
    assert.equal(reloaded.body.applicantDocumentType, 'DNI');
    assert.equal(reloaded.body.applicantDocumentNumber, '87654320');
    const drafts = await api
      .get('/itse/drafts')
      .auth(owner, { type: 'bearer' })
      .expect(200);
    assert.ok(drafts.body.some((x) => x.id === caseId));
    await api.patch(`/itse/${caseId}/draft`).auth(owner, { type: 'bearer' })
      .send({ establishmentReference: '', establishmentLocality: '' }).expect(200);
    const clearedLocation = await api.get(`/itse/${caseId}`).auth(owner, { type: 'bearer' }).expect(200);
    assert.equal(clearedLocation.body.establishmentReference, '');
    assert.equal(clearedLocation.body.establishmentLocality, '');
    assert.equal(clearedLocation.body.establishmentAddress, draftData.establishmentAddress);
    for (const invalid of [
      { establishmentReference: 'a'.repeat(301) },
      { establishmentLocality: 'a'.repeat(101) },
      { establishmentLocality: 123 },
    ]) {
      await api.patch(`/itse/${caseId}/draft`).auth(owner, { type: 'bearer' }).send(invalid).expect(400);
    }
    const afterInvalidLocation = await api.get(`/itse/${caseId}`).auth(owner, { type: 'bearer' }).expect(200);
    assert.equal(afterInvalidLocation.body.establishmentReference, '');
    assert.equal(afterInvalidLocation.body.establishmentLocality, '');
    await api.patch(`/itse/${caseId}/draft`).auth(owner, { type: 'bearer' })
      .send({ applicationCase: null, establishmentFunctions: [] }).expect(200);
    const incompleteProcedure = await api.get(`/itse/${caseId}`).auth(owner, { type: 'bearer' }).expect(200);
    assert.equal(incompleteProcedure.body.applicationCase, null);
    assert.deepEqual(incompleteProcedure.body.establishmentFunctions, []);
    const rejectedProcedure = await api.post(`/itse/${caseId}/submit`).auth(owner, { type: 'bearer' }).expect(400);
    assert.ok(rejectedProcedure.body.errors.applicationCase);
    assert.ok(rejectedProcedure.body.errors.establishmentFunctions);
    for (const invalid of [
      { applicationCase: 'OTRO' },
      { establishmentFunctions: ['DESCONOCIDA'] },
      { establishmentFunctions: ['COMERCIO', 'COMERCIO'] },
      { establishmentFunctions: null },
      { establishmentFunctions: 'COMERCIO' },
      { procedureType: 'PREVIA' },
    ]) {
      await api.patch(`/itse/${caseId}/draft`).auth(owner, { type: 'bearer' }).send(invalid).expect(400);
    }
    await api.post('/itse').auth(owner, { type: 'bearer' }).send({ ...draftData, procedureType: 'PREVIA' }).expect(400);
    await api.patch(`/itse/${caseId}/draft`).auth(owner, { type: 'bearer' })
      .send({ applicationCase: draftData.applicationCase, establishmentFunctions: draftData.establishmentFunctions }).expect(200);
    await api.patch(`/itse/${caseId}/draft`).auth(owner, { type: 'bearer' })
      .send({ applicantCondition: null }).expect(200);
    const incompleteApplicant = await api.get(`/itse/${caseId}`).auth(owner, { type: 'bearer' }).expect(200);
    assert.equal(incompleteApplicant.body.applicantCondition, null);
    const rejectedApplicant = await api.post(`/itse/${caseId}/submit`).auth(owner, { type: 'bearer' }).expect(400);
    assert.ok(rejectedApplicant.body.errors.applicantCondition);
    for (const invalid of [{ applicantCondition: 'OTRO' }, { applicantCondition: 7 }]) {
      await api.patch(`/itse/${caseId}/draft`).auth(owner, { type: 'bearer' }).send(invalid).expect(400);
    }
    await api.patch(`/itse/${caseId}/draft`).auth(owner, { type: 'bearer' })
      .send({ applicantCondition: draftData.applicantCondition }).expect(200);
    await api
      .patch(`/itse/${caseId}/draft`)
      .auth(owner, { type: 'bearer' })
      .send({ establishmentArea: null, establishmentFloorCount: null })
      .expect(200);
    const incompleteEstablishment = await api.get(`/itse/${caseId}`).auth(owner, { type: 'bearer' }).expect(200);
    assert.equal(incompleteEstablishment.body.establishmentArea, null);
    assert.equal(incompleteEstablishment.body.establishmentFloorCount, null);
    assert.equal(incompleteEstablishment.body.establishmentActivity, draftData.establishmentActivity);
    const rejectedIncomplete = await api.post(`/itse/${caseId}/submit`).auth(owner, { type: 'bearer' }).expect(400);
    assert.ok(rejectedIncomplete.body.errors.establishmentArea);
    assert.ok(rejectedIncomplete.body.errors.establishmentFloorCount);
    for (const invalid of [
      { establishmentArea: '85.5' },
      { establishmentFloorCount: 1.5 },
      { establishmentFloorCount: 2147483648 },
    ]) {
      await api.patch(`/itse/${caseId}/draft`).auth(owner, { type: 'bearer' }).send(invalid).expect(400);
    }
    await api.patch(`/itse/${caseId}/draft`).auth(owner, { type: 'bearer' })
      .send({ establishmentArea: draftData.establishmentArea, establishmentFloorCount: draftData.establishmentFloorCount }).expect(200);
    for (const invalid of [
      { documentType: 'RUC', documentNumber: '87654320', name: 'A', address: 'Av. 1', phone: '+51999222333', phoneCountry: 'PE' },
      { documentType: 'DNI', documentNumber: '123', name: 'A', address: 'Av. 1', phone: '+51999222333', phoneCountry: 'PE' },
      { documentType: 'DNI', documentNumber: '87654320', name: 'A', address: 'Av. 1', phone: 'invalid', phoneCountry: 'PE' },
      { documentType: 'DNI', documentNumber: '87654320', name: 'A', address: 'Av. 1', phone: '+12025550123', phoneCountry: 'PE' },
      { documentType: 'DNI', documentNumber: '87654320', name: 'A', address: 'Av. 1', phone: '+51999222333', phoneCountry: 'ZZ' },
    ]) {
      await api.patch('/users/me').auth(owner, { type: 'bearer' }).send(invalid).expect(400);
    }
    await api
      .patch('/users/me')
      .auth(owner, { type: 'bearer' })
      .send({
        name: '  Synthetic Applicant  ',
        documentType: ' dni ',
        documentNumber: ' 00123456 ',
        address: '  Av. Ejemplo 45, Miraflores  ',
        phone: ' +51 (999) 111-222 ',
        phoneCountry: 'PE',
      })
      .expect(200);
    for (const invalid of [
      { establishmentDistrict: 'Miraflores' },
      { establishmentBusinessName: '   ' },
      { establishmentRuc: '123' },
      { establishmentRuc: '1234567890A' },
      { establishmentActivity: '   ' },
      { establishmentOpeningHours: '   ' },
      { establishmentArea: 0 },
      { establishmentArea: -1 },
      { establishmentFloorCount: 0 },
      { establishmentOperatingFloors: '1,,2' },
    ]) {
      const field = Object.keys(invalid)[0];
      const rejected = await api
        .post('/itse')
        .auth(owner, { type: 'bearer' })
        .send({ ...draftData, ...invalid })
        .expect(400);
      assert.ok(rejected.body.errors[field]);
      await api
        .patch(`/itse/${caseId}/draft`)
        .auth(owner, { type: 'bearer' })
        .send({ ...draftData, ...invalid })
        .expect(200);
      const failedSubmission = await api
        .post(`/itse/${caseId}/submit`)
        .auth(owner, { type: 'bearer' })
        .expect(400);
      assert.ok(failedSubmission.body.errors[field]);
      const stored = await db.itseRequest.findUniqueOrThrow({ where: { id: caseId } });
      assert.equal(stored.status, 'BORRADOR');
      assert.equal(stored.startedAt, null);
      assert.equal(stored.dueAt, null);
    }
    const formats = await api
      .get('/itse/formats')
      .auth(owner, { type: 'bearer' })
      .expect(200);
    assert.ok(formats.body.academicNotice);
    assert.ok(formats.body.formats.some((item) => item.code === 'anexo-4'));
    const formatDownload = await api
      .get('/itse/formats/anexo-4/download')
      .auth(owner, { type: 'bearer' })
      .expect(200);
    assert.equal(formatDownload.headers['content-type'], 'application/pdf');
    await api
      .patch(`/itse/${caseId}/draft`)
      .auth(owner, { type: 'bearer' })
      .send({
        applicationCase: 'MODIFICACION_AMPLIACION',
        establishmentFunctions: ['EDUCACION', 'OFICINAS_ADMINISTRATIVAS'],
        applicantCondition: 'REPRESENTANTE_LEGAL',
        establishmentBusinessName: '  Titular editado  ',
        establishmentRuc: '',
        establishmentAddress: 'Av. Test 123',
        establishmentReference: '  Frente al parque José de San Martín.  ',
        establishmentLocality: '',
        establishmentDistrict: 'San Miguel',
        establishmentActivity: 'Venta de abarrotes',
        establishmentOpeningHours: 'Lunes a sábado, 08:00 a 20:00',
        establishmentArea: 123.45,
        establishmentFloorCount: 4,
        establishmentOperatingFloors: ' Semisótano,1, 2 ',
        establishmentRiskDeclaration: validRiskDeclaration,
      })
      .expect(200);
    await api
      .post(`/itse/${caseId}/submit`)
      .auth(owner, { type: 'bearer' })
      .expect(409);
    const forRisk = await api
      .post(`/itse/${caseId}/request-classification`)
      .auth(owner, { type: 'bearer' })
      .expect(201);
    assert.equal(forRisk.body.status, 'POR_CLASIFICAR');
    assert.equal(forRisk.body.dueAt, null);
    for (const token of [admin, inspector, owner]) {
      await api
        .patch(`/itse/${caseId}/classify-risk`)
        .auth(token, { type: 'bearer' })
        .send({ riskLevel: 'MEDIO', criterion: 'Forbidden' })
        .expect(403);
    }
    const classified = await api
      .patch(`/itse/${caseId}/classify-risk`)
      .auth(funcionario, { type: 'bearer' })
      .send({ riskLevel: 'MEDIO', criterion: 'Edificación educativa hasta 4 pisos' })
      .expect(200);
    assert.equal(classified.body.status, 'PENDIENTE_PAGO');
    assert.equal(classified.body.procedureCode, 'SIG_ITSE_M');
    const missingPay = await api
      .post(`/itse/${caseId}/submit`)
      .auth(owner, { type: 'bearer' })
      .expect(400);
    assert.ok(missingPay.body.errors.payment);
    const pay1 = await api
      .post(`/itse/${caseId}/payment`)
      .auth(owner, { type: 'bearer' })
      .set('Idempotency-Key', 'reg-pay-1')
      .send({})
      .expect(201);
    assert.equal(pay1.body.amount, 125.3);
    assert.equal(pay1.body.status, 'REGISTRADO');
    assert.ok(pay1.body.receiptNumber.startsWith('SIM-'));
    const annulled = await api
      .post(`/itse/${caseId}/payment/${pay1.body.id}/annul`)
      .auth(owner, { type: 'bearer' })
      .set('Idempotency-Key', 'annul-pay-1')
      .send({ reason: 'Prueba de anulación antes de presentar' })
      .expect(201);
    assert.equal(annulled.body.status, 'ANULADO');
    const pay2 = await api
      .post(`/itse/${caseId}/payment`)
      .auth(owner, { type: 'bearer' })
      .set('Idempotency-Key', 'reg-pay-2')
      .send({})
      .expect(201);
    assert.equal(pay2.body.amount, 125.3);
    const missingDj = await api
      .post(`/itse/${caseId}/submit`)
      .auth(owner, { type: 'bearer' })
      .expect(400);
    assert.ok(missingDj.body.errors.swornDeclaration);
    await api
      .post(`/itse/${caseId}/sworn-declaration`)
      .auth(owner, { type: 'bearer' })
      .attach('file', Buffer.from('not-a-pdf'), {
        filename: 'falsa.pdf',
        contentType: 'application/pdf',
      })
      .expect(400);
    const dj = await api
      .post(`/itse/${caseId}/sworn-declaration`)
      .auth(owner, { type: 'bearer' })
      .attach('file', Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n'), {
        filename: 'declaracion-jurada.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    assert.equal(dj.body.documentType, 'DECLARACION_JURADA');
    await api
      .get(`/itse/${caseId}/documents/${dj.body.id}/download`)
      .auth(owner, { type: 'bearer' })
      .expect(200);
    await api
      .post(`/itse/${caseId}/submit`)
      .auth(owner, { type: 'bearer' })
      .expect(201);
    const afterSubmit = await api
      .get(`/itse/${caseId}`)
      .auth(owner, { type: 'bearer' })
      .expect(200);
    assert.equal(afterSubmit.body.payments.length, 2);
    await api
      .post(`/itse/${caseId}/payment/${pay2.body.id}/annul`)
      .auth(owner, { type: 'bearer' })
      .set('Idempotency-Key', 'annul-after-submit')
      .send({ reason: 'No permitido' })
      .expect(409);
    const submitted = await api
      .get(`/itse/${caseId}`)
      .auth(owner, { type: 'bearer' })
      .expect(200);
    assert.equal(submitted.body.status, 'PENDIENTE');
    assert.equal(submitted.body.establishmentReference, 'Frente al parque José de San Martín.');
    assert.equal(submitted.body.establishmentLocality, '');
    assert.equal(submitted.body.applicationCase, 'MODIFICACION_AMPLIACION');
    assert.deepEqual(submitted.body.establishmentFunctions, ['EDUCACION', 'OFICINAS_ADMINISTRATIVAS']);
    assert.equal(submitted.body.applicantName, 'Synthetic Applicant');
    assert.equal(submitted.body.applicantCondition, 'REPRESENTANTE_LEGAL');
    assert.equal(submitted.body.applicantAddress, 'Av. Ejemplo 45, Miraflores');
    assert.equal(submitted.body.applicantDocumentType, 'DNI');
    assert.equal(submitted.body.applicantDocumentNumber, '00123456');
    assert.equal(submitted.body.applicantEmail, users[0].email);
    assert.equal(submitted.body.applicantPhone, '+51999111222');
    assert.equal(submitted.body.applicantPhoneCountry, 'PE');
    assert.equal(submitted.body.establishmentBusinessName, 'Titular editado');
    assert.equal(submitted.body.establishmentRuc, '');
    assert.equal(submitted.body.establishmentArea, 123.45);
    assert.equal(submitted.body.establishmentFloorCount, 4);
    assert.equal(submitted.body.establishmentOperatingFloors, 'Semisótano, 1, 2');
    assert.ok(submitted.body.startedAt);
    assert.ok(submitted.body.dueAt);
    await api.get('/itse').auth(admin, { type: 'bearer' }).expect(403);
    await api
      .get(`/itse/${caseId}`)
      .auth(admin, { type: 'bearer' })
      .expect(403);
    await api
      .get(`/itse/${caseId}/documents/1/download`)
      .auth(admin, { type: 'bearer' })
      .expect(403);
    await api
      .get(`/itse/${caseId}`)
      .auth(inspector, { type: 'bearer' })
      .expect(404);
    for (const token of [admin, inspector, owner]) {
      await api
        .patch(`/itse/${caseId}/assign-inspector`)
        .auth(token, { type: 'bearer' })
        .send({ inspectorId: users[1].id })
        .expect(403);
      await api
        .patch(`/itse/${caseId}/review`)
        .auth(token, { type: 'bearer' })
        .send({ action: 'OBSERVADO', observation: 'Forbidden' })
        .expect(403);
    }
    for (const token of [admin, inspector, funcionario]) {
      await api
        .post(`/itse/${caseId}/payment`)
        .auth(token, { type: 'bearer' })
        .send({ receiptNumber: 'forbidden' })
        .expect(403);
      await api
        .post(`/itse/${caseId}/upload`)
        .auth(token, { type: 'bearer' })
        .expect(403);
    }
    const inspectors = await api
      .get('/itse/inspectors')
      .auth(funcionario, { type: 'bearer' })
      .expect(200);
    assert.ok(inspectors.body.some((x) => x.id === users[1].id));
    for (const token of [admin, inspector, owner]) {
      await api
        .get('/itse/inspectors')
        .auth(token, { type: 'bearer' })
        .expect(403);
    }
    await api
      .patch(`/itse/${caseId}/review`)
      .auth(funcionario, { type: 'bearer' })
      .send({ action: 'APROBADO' })
      .expect(400);
    await api
      .patch(`/itse/${caseId}/assign-inspector`)
      .auth(funcionario, { type: 'bearer' })
      .send({ inspectorId: users[1].id })
      .expect(200);
    await api
      .get(`/itse/${caseId}`)
      .auth(inspector, { type: 'bearer' })
      .expect(200);
    await api
      .patch(`/itse/${caseId}/review`)
      .auth(funcionario, { type: 'bearer' })
      .send({ action: 'APROBADO' })
      .expect(400);
    for (const token of [admin, funcionario, owner]) {
      await api
        .patch(`/itse/${caseId}/inspection-result`)
        .auth(token, { type: 'bearer' })
        .send({ result: 'CONFORME', observation: 'Forbidden' })
        .expect(403);
    }
    await api
      .patch(`/itse/${caseId}/inspection-result`)
      .auth(inspector, { type: 'bearer' })
      .send({ result: 'CONFORME', observation: 'Inspección conforme en campo' })
      .expect(200);
    await api
      .patch(`/itse/${caseId}/review`)
      .auth(funcionario, { type: 'bearer' })
      .send({
        action: 'OBSERVADO',
        observation: '  Falta declaración firmada  ',
      })
      .expect(200);
    let listing = await api
      .get('/itse')
      .auth(owner, { type: 'bearer' })
      .expect(200);
    let expediente = listing.body.find((x) => x.id === caseId);
    assert.equal(expediente.status, 'OBSERVADO');
    const review = expediente.history.find(
      (x) => x.action === 'ESTADO_ACTUALIZADO',
    );
    assert.ok(review.description.includes('Falta declaración firmada'));
    assert.equal(review.actor.id, users[4].id);
    assert.ok(review.createdAt);
    assert.equal(review.actor.password, undefined);
    for (const observation of [undefined, '', '   ']) {
      await api
        .patch(`/itse/${caseId}/review`)
        .auth(funcionario, { type: 'bearer' })
        .send({ action: 'RECHAZADO', observation })
        .expect(400);
    }
    await api
      .patch(`/itse/${caseId}/review`)
      .auth(stranger, { type: 'bearer' })
      .send({ action: 'OBSERVADO', observation: 'Unauthorized' })
      .expect(403);
    const outsider = await api
      .get('/itse')
      .auth(stranger, { type: 'bearer' })
      .expect(200);
    assert.equal(
      outsider.body.some((x) => x.id === caseId),
      false,
    );
    await api
      .patch(`/itse/${caseId}/review`)
      .auth(funcionario, { type: 'bearer' })
      .send({ action: 'APROBADO' })
      .expect(200);
    listing = await api
      .get('/itse')
      .auth(owner, { type: 'bearer' })
      .expect(200);
    expediente = listing.body.find((x) => x.id === caseId);
    assert.equal(expediente.status, 'APROBADO');
    const reviews = expediente.history.filter(
      (x) => x.action === 'ESTADO_ACTUALIZADO',
    );
    assert.deepEqual(
      reviews.map((x) => x.toStatus),
      ['APROBADO', 'OBSERVADO'],
    );
    assert.ok(reviews[1].description.includes('Falta declaración firmada'));
    // Force a history FK failure: status and history must both remain unchanged.
    await assert.rejects(
      service.reviewRequest(
        caseId,
        { action: 'RECHAZADO', observation: 'Must roll back' },
        -1,
        'FUNCIONARIO',
      ),
    );
    const saved = await db.itseRequest.findUnique({
      where: { id: caseId },
      include: { history: true },
    });
    assert.equal(saved.status, 'APROBADO');
    assert.equal(
      saved.history.filter((x) => x.action === 'ESTADO_ACTUALIZADO').length,
      2,
    );
  } finally {
    if (caseId) await db.itseRequest.delete({ where: { id: caseId } });
    await db.user.deleteMany({ where: { id: { in: users.map((x) => x.id) } } });
    await app.close();
  }
});
