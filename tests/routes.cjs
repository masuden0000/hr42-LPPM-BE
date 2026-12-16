// Run after npm run build. Requests use the real database inside one rolled-back transaction.
process.env.NODE_ENV = "test";
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const connection = require("../dist/db");
const { users } = require("../dist/db/schema");
const { hashPassword } = require("../dist/lib/password");
const { createApp } = require("../dist/app");

const paths = new Set();
async function exercise(base, adminEmail, password, group) {
  async function request(method, path, token, body, expected) {
    const response = await fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json", ...(token && {Authorization: "Bearer " + token}) },
      body: body && JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(expected ? response.status === expected : response.ok, true,
      method + " " + path + " returned " + response.status + " " + result.message);
    if (response.ok) paths.add(method + " " + path.split("?")[0].replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, ":id"));
    return result.data;
  }

  const email = randomUUID() + "@example.invalid";
  await request("GET", "/health");
  await request("GET", "/admin/books", null, null, 401);
  await request("GET", "/books?limit=0", null, null, 422);
  await request("POST", "/auth/register", null, {email, nama:"Penguji API", password});
  const { token: user } = await request("POST", "/auth/login", null, {email,password});
  await request("GET", "/admin/books", user, null, 403);
  const { token: admin } = await request("POST", "/auth/admin/login", null, {email:adminEmail,password});
  if (group === "account") {
    await request("GET", "/auth/me", admin);
    await request("GET", "/auth/me", user);
    await request("PATCH", "/profile", user, {nama:"Penguji Profil",email});
    await request("PATCH", "/profile/password", user, {currentPassword:password,password:password+"B"});
    const { otp } = await request("POST", "/auth/forgot-password", null, {email});
    await request("POST", "/auth/verify-otp", null, {email,otp});
    await request("POST", "/auth/reset-password", null, {email,password});
    await request("POST", "/auth/login", null, {email,password});
    await request("PATCH","/profile/password",admin,{currentPassword:password,newPassword:password+"B"});
    const altAdminEmail = "alt-" + email;
    await request("PATCH","/profile/email",admin,{currentPassword:password+"B",newEmail:altAdminEmail});
    await request("POST","/auth/admin/login",null,{email:altAdminEmail,password:password+"B"});
    await request("POST","/auth/logout",admin);
    return;
  }
  const { id: address } = await request("POST","/addresses",user,{namaPenerima:"Penguji API",telepon:"08100000000",alamatLengkap:"Jalan pengujian 123",provinsi:"Provinsi Uji",kota:"Kota Uji",kodePos:"12345"});
  await request("GET","/addresses",user);
  await request("PATCH","/addresses/"+address,user,{namaPenerima:"Penerima Uji"});
  const name = "Uji " + randomUUID();
  const category = await request("POST","/admin/categories",admin,{nama:name});
  await request("PATCH","/admin/categories/"+category.id,admin,{deskripsi:"Pengujian sementara"});
  await request("GET","/admin/categories",admin);
  await request("GET","/categories");
  let submissionId;
  if (group === "catalog") {
    const submission = await request("POST","/submissions",user,{judulKarya:name,kategori:name,penulis:"Penguji",deskripsi:"Pengujian endpoint"});
    await request("GET","/submissions",user);
    await request("GET","/submissions/"+submission.id,user);
    await request("GET","/admin/submissions",admin);
    await request("GET","/admin/submissions/"+submission.kode,admin);
    await request("PATCH","/admin/submissions/"+submission.kode+"/status",admin,{status:"diproses"});
    await request("PATCH","/admin/submissions/"+submission.id+"/status",admin,{status:"menunggu"});
    submissionId = submission.id;
  }
  const book = await request("POST","/admin/books",admin,{judul:name,categoryId:category.id,submissionId,deskripsi:name,isbn:"123456789",tahunTerbit:"2026",harga:10000,stok:5,daftarPenulis:["Penguji"]});
  if (submissionId) assert.equal(book.submissionId,submissionId);
  await request("PATCH","/admin/books/"+book.slug,admin,{harga:11000});
  await request("PATCH","/admin/books/"+book.id+"/status",admin,{status:"published"});
  assert.equal((await request("GET","/books?q="+encodeURIComponent(name)))[0].id, book.id);
  await request("GET","/books/"+book.id);
  await request("GET","/admin/books?limit=1",admin);
  await request("GET","/admin/books/"+book.id,admin);
  if (group === "orders") {
    await request("GET","/cart",user);
    const item = {bookId:book.id,qty:1};
    await request("POST","/cart/items",user,{...item,qty:6},409);
    await request("POST","/cart/items",user,item);
    await request("PATCH","/cart/items/"+book.id,user,{qty:2});
    await request("DELETE","/cart/items/"+book.id,user);
    await request("POST","/cart/items",user,item);
    await request("DELETE","/cart",user);
    const order = await request("POST","/orders",user,{addressId:address,items:[item],paymentMethod:"BNI_VA"});
    assert.equal(order.total, 11000 + order.shippingFee + order.adminFee);
    await request("GET","/orders",user);
    await request("GET","/orders/"+order.id,user);
    await request("POST","/orders/"+order.id+"/pay",user);
    assert.equal((await request("GET","/admin/books/"+book.id,admin)).stok,4);
    await request("GET","/admin/orders",admin);
    await request("GET","/admin/orders/"+order.id,admin);
    await request("PATCH","/admin/orders/"+order.id+"/status",admin,{status:"selesai"});
  }
  await request("GET","/admin/dashboard/stats",admin);
  await request("DELETE","/addresses/"+address,user);
  await request("DELETE","/admin/books/"+book.id,admin);
  await request("DELETE","/admin/categories/"+category.id,admin);

}

async function testGroup(group) {
  const db = connection.db;
  const rollback = new Error("End test transaction");
  try {
    await db.transaction(async (tx) => {
      // The compiled controllers share this export. Nested writes use PostgreSQL savepoints.
      connection.db = tx;
      const email = randomUUID() + "@example.invalid";
      const password = "Test9-" + randomUUID();
      await tx.insert(users).values({email, nama:"Admin Pengujian",role:"admin",passwordHash:await hashPassword(password)});
      const server = createApp().listen(0, "127.0.0.1");
      try {
        await new Promise((resolve,reject) => server.once("listening",resolve).once("error",reject));
        const base = "http://127.0.0.1:" + server.address().port;
        assert.equal((await fetch(base)).status, 200);
        await exercise(base+"/api/v1",email,password,group);
      } finally {
        await new Promise(resolve => server.close(resolve));
        connection.db = db;
      }
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
    console.log(group + " passed and rolled back.");
  }
}
async function main() {
  try {
    for (const group of ["account", "catalog", "orders"]) await testGroup(group);
    assert.equal(paths.size, 49);
    console.log(paths.size + " unique /api/v1 routes passed.");
  } finally {
    await connection.sqlClient.end();
  }
}
main().catch(error => {console.error(error.message); process.exitCode=1;});
