// Run after npm run build. Requests use the real database inside one rolled-back transaction.
process.env.NODE_ENV = "test";
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const connection = require("../dist/db");
const { users } = require("../dist/db/schema");
const { hashPassword } = require("../dist/core/security/password");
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
  const initialAddress = "Jalan pendaftaran pengujian 123";
  const registration = {email, nama:"Penguji API", password, ...(group === "catalog" ? {} : {alamat: initialAddress})};
  if (group === "account") {
    await request("POST", "/auth/register", null, {...registration, alamat: "   "}, 422);
  }
  const registered = await request("POST", "/auth/register", null, registration, 201);
  const { token: user, user: loggedIn } = await request("POST", "/auth/login", null, {email,password});
  assert.deepEqual(loggedIn.alamatList, registered.user.alamatList);
  const [registeredAddress] = loggedIn.alamatList;
  if (group === "catalog") assert.equal(registeredAddress, undefined);
  else {
    assert.equal(registeredAddress.alamatLengkap, initialAddress);
    assert.equal(registeredAddress.telepon, "");
  }
  await request("GET", "/admin/books", user, null, 403);
  const { token: admin } = await request("POST", "/auth/admin/login", null, {email:adminEmail,password});
  if (group === "account") {
    await request("POST", "/auth/register", null, {...registration, email: email.toUpperCase()}, 409);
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
    await request("POST", "/submissions/public/sign-upload", null, { files: [] }, 422);
    await request("POST", "/admin/uploads/product-images/sign", admin, { files: [] }, 422);
    await request("POST", "/admin/uploads/product-preview/sign", admin, {
      file: { filename: "bukan-pdf.txt", mimeType: "text/plain", sizeBytes: 64 },
    }, 422);
    await request("POST", "/submissions/public", null, {}, 422);
    await request("POST", "/submissions/public", null, {
      judulKarya: name + " Publik",
      kategori: name,
      penulis: "Admin Publisher",
      deskripsi: "Pengiriman lintas sistem tanpa sesi admin e-commerce",
    }, 201);
    await request("POST", "/submissions", user, {}, 403);
    await request("GET", "/submissions", user, undefined, 403);
    const submission = await request("POST","/submissions",admin,{judulKarya:name,kategori:name,penulis:"Penguji",deskripsi:"Pengujian endpoint"});
    await request("GET","/submissions",admin);
    await request("GET","/submissions/"+submission.id,admin);
    await request("GET","/admin/submissions",admin);
    await request("GET","/admin/submissions/"+submission.kode,admin);
    await request("PATCH","/admin/submissions/"+submission.kode+"/status",admin,{status:"diproses"});
    await request("PATCH","/admin/submissions/"+submission.id+"/status",admin,{status:"menunggu"});
    submissionId = submission.id;
  }
  const book = await request("POST","/admin/books",admin,{judul:name,categoryId:category.id,submissionId,deskripsi:name,isbn:"123456789",tahunTerbit:"2026",harga:10000,daftarPenulis:["Penguji"]});
  assert.equal(Object.hasOwn(book, "stok"), false);
  if (submissionId) assert.equal(book.submissionId,submissionId);
  await request("PATCH","/admin/books/"+book.slug,admin,{harga:11000});
  await request("PATCH","/admin/books/"+book.id+"/status",admin,{status:"published"});
  assert.equal((await request("GET","/books?q="+encodeURIComponent(name)))[0].id, book.id);
  const publicBook = await request("GET","/books/"+book.id);
  await request("GET","/admin/books?limit=1",admin);
  assert.deepEqual(publicBook, await request("GET","/admin/books/"+book.id,admin));
  if (group === "catalog") {
    const changes = {
      judul: name + " (edisi revisi)",
      deskripsi: "Sinopsis buku sesudah pembaruan.",
      isbn: "9786239335016",
      tahunTerbit: "2027",
      berat: 0.45,
      panjang: 24,
      lebar: 16,
      tinggi: 2,
      daftarPenulis: ["Penulis Pertama", "Penulis Kedua"],
      kataKunci: ["penerbitan", "katalog"],
      coverUrl: "/images/sampul-uji.png",
      gambarProduk: ["/images/belakang-uji.png", "/images/dalam-uji.png", "/images/belakang-uji.png"],
      previewDokumen: {nama:"preview-uji.pdf",tipe:"PDF",ukuran:"250 KB",url:"/previews/uji.pdf"},
      harga: 9000,
      originalPrice: 12000,
      discountLabel: "Diskon 25%",
    };
    const updated = await request("PATCH","/admin/books/"+book.slug,admin,changes);
    assert.equal(updated.slug, book.slug);
    assert.equal(updated.coverUrl, changes.coverUrl);
    const oldLink = await fetch(base+"/books/"+book.slug);
    assert.equal(oldLink.status, 200);
    assert.deepEqual((await oldLink.json()).data, updated);
    assert.equal(updated.judul, changes.judul);
    assert.deepEqual(updated.previewDokumen, changes.previewDokumen);
    assert.deepEqual(updated.gambarProduk, [changes.coverUrl, "/images/belakang-uji.png", "/images/dalam-uji.png"]);
    assert.deepEqual(updated.daftarPenulis, changes.daftarPenulis);
    assert.deepEqual(updated.discount, {originalPrice:changes.originalPrice,discountLabel:changes.discountLabel});
    await request("PATCH","/admin/books/"+book.id+"/status",admin,{status:"archived"});
    await request("GET","/books/"+book.id,null,null,404);
  }
  if (group === "orders") {
    await request("GET","/cart",user);
    const item = {bookId:book.id,qty:6};
    await request("POST","/orders",user,{addressId:registeredAddress.id,items:[item],paymentMethod:"BNI_VA"},422);
    await request("PATCH","/addresses/"+registeredAddress.id,user,{telepon:"08100000000",provinsi:"Provinsi Uji",kota:"Kota Uji",kodePos:"12345"});
    const cart = await request("POST","/cart/items",user,item);
    assert.equal(cart.items[0].qty, 6);
    await request("POST","/cart/items",user,{...item,qty:94},409);
    await request("PATCH","/cart/items/"+book.id,user,{qty:2});
    await request("DELETE","/cart/items/"+book.id,user);
    await request("POST","/cart/items",user,item);
    await request("DELETE","/cart",user);
    for (const paymentMethod of ["BCA_VA", "BRI_VA"]) {
      await request("POST", "/orders", user, { addressId: registeredAddress.id, items: [item], paymentMethod }, 422);
    }
    const order = await request("POST","/orders",user,{addressId:registeredAddress.id,items:[item],paymentMethod:"BNI_VA"});
    assert.equal(order.paymentMethod, "BNI_VA");
    assert.equal(order.shipping.courier, "J&T Express Indonesia");
    assert.equal(order.total, 11000 * item.qty + order.shippingFee + order.adminFee);
    await request("GET","/orders",user);
    await request("GET","/orders/"+order.id,user);
    const beforePayment = await request("GET","/book-collections");
    assert.ok(beforePayment.latest.some((entry) => entry.id === book.id));
    assert.ok(!beforePayment.bestsellers.some((entry) => entry.id === book.id));

    const paid = await request("POST","/orders/"+order.id+"/pay",user);
    assert.equal(paid.status, "paid");
    assert.equal(paid.items[0].qty, item.qty);
    assert.equal(paid.shipping?.courier, "J&T Express Indonesia");
    assert.ok(paid.shipping?.history?.length > 0);
    const afterPayment = await request("GET","/book-collections");
    assert.ok(afterPayment.bestsellers.some((entry) => entry.id === book.id));
    await request("POST","/orders/"+order.id+"/pay",user,undefined,409);
    await request("GET","/admin/orders",admin);
    await request("GET","/admin/orders/"+order.id,admin);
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
    assert.equal(paths.size, 50);
    console.log(paths.size + " unique /api/v1 routes passed.");
  } finally {
    await connection.sqlClient.end();
  }
}
main().catch(error => {console.error(error.message); process.exitCode=1;});
