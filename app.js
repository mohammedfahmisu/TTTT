// MicroPOS Arabic - LocalStorage single-page app
(function(){
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));

  // --- Data Layer (localStorage) ---
  const DBKEY = "micropos_ar_v1";
  const nowISO = () => new Date().toISOString().slice(0,10);

  const emptyDB = {
    settings: { storeName: "متجر النور", currency: "₪", defaultTax: 0 },
    users: [{username:"admin", password:"admin123"}],
    session: { loggedIn: false, username: null },
    products: [],
    customers: [],
    suppliers: [],
    sales: [],         // invoices: {id,date,customerId,items:[{productId,qty,price}], tax, total, method}
    purchases: [],     // invoices: {id,date,supplierId,items:[{productId,qty,price}], tax, total, method}
    expenses: [],      // {id, cat, desc, amount, date}
    cash: [],          // {id, type:'in'|'out', desc, amount, date}
    seq: { product:1, customer:1, supplier:1, sale:1, purch:1, expense:1, cash:1 }
  };

  function loadDB(){
    const raw = localStorage.getItem(DBKEY);
    if(!raw){
      // seed sample data
      const db = structuredClone(emptyDB);
      db.products = [
        {id:1, category:"مشروبات", name:"مياه 1.5ل", price:3, qty:20, min:5},
        {id:2, category:"مواد غذائية", name:"سكر 1كغ", price:7, qty:8, min:5},
        {id:3, category:"منظفات", name:"سائل جلي", price:5, qty:3, min:5}
      ];
      db.customers = [{id:1, name:"أحمد", phone:"0599...", addr:"غزة"}];
      db.suppliers = [{id:1, name:"شركة الإمداد", phone:"09...", addr:""}];
      db.seq = { product:4, customer:2, supplier:2, sale:1, purch:1, expense:1, cash:1 };
      db.session = { loggedIn:false, username:null };
      localStorage.setItem(DBKEY, JSON.stringify(db));
      return db;
    }
    try { return JSON.parse(raw); } catch { return structuredClone(emptyDB); }
  }
  function saveDB(db){ localStorage.setItem(DBKEY, JSON.stringify(db)); }

  let db = loadDB();

  // --- Auth ---
  $("#btnLogin").addEventListener("click", () => {
    const u = $("#loginUser").value.trim();
    const p = $("#loginPass").value.trim();
    const ok = db.users.some(x=>x.username===u && x.password===p);
    if(ok){
      db.session = {loggedIn:true, username:u};
      saveDB(db);
      $("#loginView").hidden = true;
      $("#tabs").hidden = false;
      $("#views").hidden = false;
      toast("تم تسجيل الدخول بنجاح");
      initApp();
    }else{
      alert("بيانات الدخول غير صحيحة. المستخدم: admin كلمة المرور: admin123");
    }
  });

  // Auto-open if already logged in
  if(db.session.loggedIn){
    $("#loginView").hidden = true;
    $("#tabs").hidden = false;
    $("#views").hidden = false;
  }

  // --- Tabs ---
  $$("#tabs button").forEach(btn => btn.addEventListener("click", () => {
    $$("#tabs button").forEach(b=>b.classList.remove("active"));
    btn.classList.add("active");
    const tab = btn.getAttribute("data-tab");
    $$(".view").forEach(v=>v.classList.remove("active"));
    $("#view-"+tab).classList.add("active");
    refreshAll();
  }));

  // --- Settings Modal ---
  $("#btnSettings").addEventListener("click", () => {
    $("#storeName").value = db.settings.storeName || "";
    $("#currency").value = db.settings.currency || "₪";
    $("#defaultTax").value = db.settings.defaultTax ?? 0;
    $("#settingsModal").hidden = false;
  });
  $("#closeSettings").addEventListener("click", ()=> $("#settingsModal").hidden = true);
  $("#saveSettings").addEventListener("click", ()=>{
    db.settings.storeName = $("#storeName").value.trim() || "متجر";
    db.settings.currency = $("#currency").value || "₪";
    db.settings.defaultTax = Number($("#defaultTax").value||0);
    saveDB(db);
    $("#settingsModal").hidden = true;
    toast("تم حفظ الإعدادات");
    refreshAll();
  });

  // --- Backup Import/Export ---
  $("#btnBackupExport").addEventListener("click", ()=>{
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(db)], {type:"application/json"}));
    a.download = "micropos-backup-"+Date.now()+".json";
    a.click();
  });
  $("#backupFile").addEventListener("change", (e)=>{
    const f = e.target.files[0];
    if(!f) return;
    const r = new FileReader();
    r.onload = ()=>{
      try{
        const imported = JSON.parse(r.result);
        db = imported;
        saveDB(db);
        toast("تم استيراد النسخة الاحتياطية");
        refreshAll();
      }catch(err){ alert("ملف غير صالح"); }
    };
    r.readAsText(f);
  });

  // --- Utils ---
  function toast(msg){
    const d = document.createElement("div");
    d.textContent = msg;
    d.style.position="fixed"; d.style.bottom="16px"; d.style.left="50%"; d.style.transform="translateX(-50%)";
    d.style.background="#2563eb"; d.style.color="#fff"; d.style.padding="10px 14px"; d.style.borderRadius="12px";
    d.style.boxShadow="0 10px 20px rgba(0,0,0,.2)";
    document.body.appendChild(d);
    setTimeout(()=>d.remove(),1600);
  }
  function confirmDialog(text){
    return new Promise(res=>{
      $("#confirmText").textContent = text || "هل أنت متأكد؟";
      $("#confirmModal").hidden = false;
      const onYes = ()=>{ cleanup(); res(true); };
      const onNo  = ()=>{ cleanup(); res(false); };
      function cleanup(){
        $("#confirmModal").hidden = true;
        $("#confirmYes").removeEventListener("click", onYes);
        $("#confirmNo").removeEventListener("click", onNo);
      }
      $("#confirmYes").addEventListener("click", onYes);
      $("#confirmNo").addEventListener("click", onNo);
    });
  }
  function formatMoney(v){ return (Number(v||0)).toFixed(2) + " " + (db.settings.currency||"₪"); }
  function nextId(key){ const n = (db.seq[key]||1); db.seq[key]=n+1; saveDB(db); return n; }
  const betweenDates = (d,from,to)=>{
    if(!from && !to) return true;
    const x = d;
    if(from && x < from) return false;
    if(to && x > to) return false;
    return true;
  }

  // --- Rendering helpers ---
  function renderTable(headers, rows){
    const thead = "<thead><tr>"+headers.map(h=>`<th>${h}</th>`).join("")+"</tr></thead>";
    const tbody = "<tbody>"+(rows.length?rows.map(r=>"<tr>"+r.map(c=>`<td>${c}</td>`).join("")+"</tr>`).join(""):"<tr><td colspan='"+headers.length+"'>لا توجد بيانات</td></tr>")+"</tbody>";
    return `<table>${thead}${tbody}</table>`;
  }

  // --- Products CRUD ---
  function bindProducts(){
    $("#productForm").addEventListener("submit", (e)=>{
      e.preventDefault();
      const id = Number($("#productId").value||0);
      const item = {
        category: $("#productCategory").value.trim(),
        name: $("#productName").value.trim(),
        price: Number($("#productPrice").value||0),
        qty: Number($("#productQty").value||0),
        min: Number($("#productMin").value||0)
      };
      if(!item.category || !item.name) return alert("يرجى ملء الحقول المطلوبة");
      if(id){
        const idx = db.products.findIndex(x=>x.id===id);
        if(idx>-1){ db.products[idx] = {...db.products[idx], ...item}; }
      }else{
        item.id = nextId("product");
        db.products.push(item);
      }
      saveDB(db);
      resetProductForm();
      toast("تم الحفظ");
      refreshProducts();
    });
    $("#resetProductForm").addEventListener("click", resetProductForm);
    $("#searchProducts").addEventListener("input", refreshProducts);
    $("#btnExportProducts").addEventListener("click", ()=>{
      const headers = ["ID","Category","Name","Price","Qty","Min"];
      const lines = [headers.join(",")]
        .concat(db.products.map(p=>[p.id,p.category,p.name,p.price,p.qty,p.min].join(",")));
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([lines.join("\n")], {type:"text/csv"}));
      a.download = "products.csv";
      a.click();
    });
    refreshProducts();
  }
  function resetProductForm(){
    $("#productId").value="";
    $("#productCategory").value="";
    $("#productName").value="";
    $("#productPrice").value="";
    $("#productQty").value="";
    $("#productMin").value="";
  }
  function refreshProducts(){
    const q = ($("#searchProducts").value||"").toLowerCase();
    const rows = db.products
      .filter(p => !q || [p.category,p.name].some(s=>String(s).toLowerCase().includes(q)))
      .map(p=>{
        const status = p.qty <= (p.min||0) ? `<span class="badge low">منخفض</span>` : `<span class="badge ok">جيد</span>`;
        return [
          p.id,
          p.category,
          p.name,
          formatMoney(p.price),
          p.qty,
          p.min||0,
          status,
          `<div class="action-btns">
            <button class="btn btn-warning" data-act="edit" data-id="${p.id}">تعديل</button>
            <button class="btn btn-danger" data-act="del" data-id="${p.id}">حذف</button>
          </div>`
        ];
      });
    $("#productsTable").innerHTML = renderTable(
      ["#","الفئة","المنتج","السعر","الكمية","حد التنبيه","الحالة","إجراءات"],
      rows
    );
    // actions
    $("#productsTable").querySelectorAll("button").forEach(b=>{
      b.addEventListener("click", async () => {
        const id = Number(b.getAttribute("data-id"));
        const p = db.products.find(x=>x.id===id);
        const act = b.getAttribute("data-act");
        if(act==="edit" && p){
          $("#productId").value = p.id;
          $("#productCategory").value = p.category;
          $("#productName").value = p.name;
          $("#productPrice").value = p.price;
          $("#productQty").value = p.qty;
          $("#productMin").value = p.min||0;
          window.scrollTo({top:0,behavior:"smooth"});
        }else if(act==="del"){
          if(await confirmDialog("حذف المنتج؟")){
            db.products = db.products.filter(x=>x.id!==id);
            saveDB(db); refreshProducts();
            toast("تم الحذف");
          }
        }
      });
    });
    refreshLowStock();
  }

  // Customers CRUD
  function bindCustomers(){
    $("#customerForm").addEventListener("submit", (e)=>{
      e.preventDefault();
      const id = Number($("#customerId").value||0);
      const item = {
        name: $("#customerName").value.trim(),
        phone: $("#customerPhone").value.trim(),
        addr: $("#customerAddr").value.trim()
      };
      if(!item.name) return alert("يرجى كتابة اسم العميل");
      if(id){
        const idx = db.customers.findIndex(x=>x.id===id);
        if(idx>-1) db.customers[idx] = {...db.customers[idx], ...item};
      }else{
        item.id = nextId("customer");
        db.customers.push(item);
      }
      saveDB(db);
      resetCustomerForm();
      toast("تم الحفظ");
      refreshCustomers();
    });
    $("#resetCustomerForm").addEventListener("click", resetCustomerForm);
    refreshCustomers();
  }
  function resetCustomerForm(){ $("#customerId").value=""; $("#customerName").value=""; $("#customerPhone").value=""; $("#customerAddr").value=""; }
  function refreshCustomers(){
    const rows = db.customers.map(c=>[
      c.id, c.name, c.phone||"", c.addr||"",
      `<div class="action-btns">
        <button class="btn btn-warning" data-act="edit" data-id="${c.id}">تعديل</button>
        <button class="btn btn-danger" data-act="del" data-id="${c.id}">حذف</button>
      </div>`
    ]);
    $("#customersTable").innerHTML = renderTable(["#","الاسم","الهاتف","العنوان","إجراءات"], rows);
    $("#customersTable").querySelectorAll("button").forEach(b=>b.addEventListener("click", async ()=>{
      const id = Number(b.getAttribute("data-id"));
      const c = db.customers.find(x=>x.id===id);
      const act = b.getAttribute("data-act");
      if(act==="edit" && c){
        $("#customerId").value=c.id; $("#customerName").value=c.name; $("#customerPhone").value=c.phone||""; $("#customerAddr").value=c.addr||"";
        window.scrollTo({top:0,behavior:"smooth"});
      }else if(act==="del"){
        if(await confirmDialog("حذف العميل؟")){
          db.customers = db.customers.filter(x=>x.id!==id);
          saveDB(db); refreshCustomers(); toast("تم الحذف");
        }
      }
    }));
    fillCustomerSelects();
  }

  // Suppliers CRUD
  function bindSuppliers(){
    $("#supplierForm").addEventListener("submit", (e)=>{
      e.preventDefault();
      const id = Number($("#supplierId").value||0);
      const item = {
        name: $("#supplierName").value.trim(),
        phone: $("#supplierPhone").value.trim(),
        addr: $("#supplierAddr").value.trim()
      };
      if(!item.name) return alert("يرجى كتابة اسم المورد");
      if(id){
        const idx = db.suppliers.findIndex(x=>x.id===id);
        if(idx>-1) db.suppliers[idx] = {...db.suppliers[idx], ...item};
      }else{
        item.id = nextId("supplier");
        db.suppliers.push(item);
      }
      saveDB(db);
      resetSupplierForm();
      toast("تم الحفظ");
      refreshSuppliers();
    });
    $("#resetSupplierForm").addEventListener("click", resetSupplierForm);
    refreshSuppliers();
  }
  function resetSupplierForm(){ $("#supplierId").value=""; $("#supplierName").value=""; $("#supplierPhone").value=""; $("#supplierAddr").value=""; }
  function refreshSuppliers(){
    const rows = db.suppliers.map(s=>[
      s.id, s.name, s.phone||"", s.addr||"",
      `<div class="action-btns">
        <button class="btn btn-warning" data-act="edit" data-id="${s.id}">تعديل</button>
        <button class="btn btn-danger" data-act="del" data-id="${s.id}">حذف</button>
      </div>`
    ]);
    $("#suppliersTable").innerHTML = renderTable(["#","الاسم","الهاتف","العنوان","إجراءات"], rows);
    $("#suppliersTable").querySelectorAll("button").forEach(b=>b.addEventListener("click", async ()=>{
      const id = Number(b.getAttribute("data-id"));
      const s = db.suppliers.find(x=>x.id===id);
      const act = b.getAttribute("data-act");
      if(act==="edit" && s){
        $("#supplierId").value=s.id; $("#supplierName").value=s.name; $("#supplierPhone").value=s.phone||""; $("#supplierAddr").value=s.addr||"";
        window.scrollTo({top:0,behavior:"smooth"});
      }else if(act==="del"){
        if(await confirmDialog("حذف المورد؟")){
          db.suppliers = db.suppliers.filter(x=>x.id!==id);
          saveDB(db); refreshSuppliers(); toast("تم الحذف");
        }
      }
    }));
    fillSupplierSelects();
  }

  // Invoices common
  function calcInvoice(items, taxPct){
    const sub = items.reduce((a,it)=>a + (Number(it.qty||0)*Number(it.price||0)), 0);
    const taxAmt = sub * (Number(taxPct||0)/100);
    return {sub, taxAmt, total: sub + taxAmt};
  }
  function productOptions(){
    return db.products.map(p=>`<option value="${p.id}">${p.name} - ${formatMoney(p.price)} (متاح ${p.qty})</option>`).join("");
  }
  function fillCustomerSelects(){
    $("#salesCustomer").innerHTML = '<option value="">-- اختر عميل --</option>' + db.customers.map(c=>`<option value="${c.id}">${c.name}</option>`).join("");
  }
  function fillSupplierSelects(){
    $("#purchSupplier").innerHTML = '<option value="">-- اختر مورد --</option>' + db.suppliers.map(s=>`<option value="${s.id}">${s.name}</option>`).join("");
  }
  function refreshLowStock(){
    const low = db.products.filter(p=>p.qty <= (p.min||0));
    $("#statLowStock").textContent = low.length;
    const rows = low.map(p=>[p.id, p.name, p.qty, p.min||0, `<span class="badge low">منخفض</span>`]);
    $("#lowStockList").innerHTML = renderTable(["#","المنتج","الكمية","الحد","الحالة"], rows);
  }

  // Sales
  let salesItems = [];
  function bindSales(){
    $("#salesProduct").innerHTML = productOptions();
    $("#salesDate").value = nowISO();
    $("#salesTax").value = db.settings.defaultTax || 0;

    $("#salesCustomer").addEventListener("change", ()=>{
      $("#salesPrevBalance").value = formatMoney(customerBalance(Number($("#salesCustomer").value||0)));
    });

    $("#addSalesItem").addEventListener("click", ()=>{
      const pid = Number($("#salesProduct").value);
      const qty = Number($("#salesQty").value||0);
      const price = Number($("#salesPrice").value||0) || (db.products.find(p=>p.id===pid)?.price || 0);
      if(!pid || qty<=0) return alert("اختر منتجاً وحدد كمية صحيحة");
      salesItems.push({productId:pid, qty, price});
      $("#salesQty").value=""; $("#salesPrice").value="";
      refreshSalesItems();
    });
    $("#salesTax").addEventListener("input", refreshSalesTotals);

    $("#salesForm").addEventListener("submit", (e)=>{
      e.preventDefault();
      const cid = Number($("#salesCustomer").value||0);
      if(!cid) return alert("اختر العميل");
      if(!salesItems.length) return alert("أضف عناصر للفاتورة");
      // check stock
      for(const it of salesItems){
        const p = db.products.find(x=>x.id===it.productId);
        if(!p || p.qty < it.qty) return alert("كمية غير متاحة للمنتج: "+(p?.name||it.productId));
      }
      const calc = calcInvoice(salesItems, Number($("#salesTax").value||0));
      const inv = {
        id: nextId("sale"),
        date: $("#salesDate").value || nowISO(),
        customerId: cid,
        items: salesItems.map(x=>({...x})),
        tax: Number($("#salesTax").value||0),
        total: Number(calc.total.toFixed(2)),
        method: $("#salesPayMethod").value || "cash"
      };
      db.sales.push(inv);
      // stock update
      salesItems.forEach(it=>{
        const p = db.products.find(x=>x.id===it.productId);
        if(p) p.qty -= Number(it.qty||0);
      });
      // cashbox if cash
      if(inv.method==="cash"){
        db.cash.push({id:nextId("cash"), type:"in", desc:`تحصيل فاتورة بيع #${inv.id}`, amount:inv.total, date:inv.date});
      }
      saveDB(db);
      toast("تم حفظ الفاتورة");
      salesItems = [];
      refreshSales();
    });
    $("#newSalesInvoice").addEventListener("click", ()=>{
      salesItems = [];
      $("#salesItemsTable").innerHTML = "";
      $("#salesDate").value = nowISO();
      $("#salesTax").value = db.settings.defaultTax||0;
      $("#salesCustomer").value = "";
      $("#salesPrevBalance").value = "";
      refreshSalesTotals();
    });

    refreshSales();
  }
  function refreshSales(){
    $("#salesProduct").innerHTML = productOptions();
    refreshSalesItems();
    // saved invoices
    const rows = db.sales.slice().reverse().map(inv=>[
      inv.id, inv.date, (db.customers.find(c=>c.id===inv.customerId)?.name)||"غير معروف",
      formatMoney(inv.total), inv.method==="cash"?"نقدي":"آجل",
      `<div class="action-btns">
        <button class="btn btn-outline" data-act="view" data-id="${inv.id}">عرض</button>
        <button class="btn btn-danger" data-act="del" data-id="${inv.id}">حذف</button>
      </div>`
    ]);
    $("#salesInvoicesTable").innerHTML = renderTable(["#","التاريخ","العميل","الإجمالي","الدفع","إجراءات"], rows);
    $("#salesInvoicesTable").querySelectorAll("button").forEach(b=>b.addEventListener("click", async ()=>{
      const id = Number(b.getAttribute("data-id"));
      const inv = db.sales.find(x=>x.id===id);
      const act = b.getAttribute("data-act");
      if(act==="view" && inv){
        // load into form
        $("#salesCustomer").value = inv.customerId;
        $("#salesDate").value = inv.date;
        $("#salesTax").value = inv.tax;
        salesItems = inv.items.map(x=>({...x}));
        $("#salesPayMethod").value = inv.method;
        $("#salesPrevBalance").value = formatMoney(customerBalance(inv.customerId));
        refreshSalesItems();
        window.scrollTo({top:0,behavior:"smooth"});
      }else if(act==="del"){
        if(await confirmDialog("حذف الفاتورة؟")){
          // rollback stock
          const inv = db.sales.find(x=>x.id===id);
          if(inv){
            inv.items.forEach(it=>{
              const p = db.products.find(x=>x.id===it.productId);
              if(p) p.qty += Number(it.qty||0);
            });
          }
          db.sales = db.sales.filter(x=>x.id!==id);
          // remove cash entry if exists
          db.cash = db.cash.filter(c=>!(c.desc===`تحصيل فاتورة بيع #${id}`));
          saveDB(db); refreshSales(); toast("تم الحذف");
        }
      }
    }));
    // stats
    const today = nowISO();
    const salesToday = db.sales.filter(s=>s.date===today).reduce((a,s)=>a+s.total,0);
    $("#statSalesToday").textContent = salesToday.toFixed(2);
    updateCashBalance();
  }
  function refreshSalesItems(){
    const rows = salesItems.map((it,idx)=>{
      const p = db.products.find(x=>x.id===it.productId);
      return [
        idx+1, p?.name||it.productId, it.qty, formatMoney(it.price), formatMoney(it.qty*it.price),
        `<div class="action-btns">
          <button class="btn btn-warning" data-act="edit" data-idx="${idx}">تعديل</button>
          <button class="btn btn-danger" data-act="del" data-idx="${idx}">حذف</button>
        </div>`
      ];
    });
    $("#salesItemsTable").innerHTML = renderTable(["#","المنتج","الكمية","السعر","الإجمالي","إجراءات"], rows);
    $("#salesItemsTable").querySelectorAll("button").forEach(b=>b.addEventListener("click", ()=>{
      const idx = Number(b.getAttribute("data-idx"));
      const act = b.getAttribute("data-act");
      if(act==="edit"){
        const it = salesItems[idx];
        $("#salesProduct").value = it.productId;
        $("#salesQty").value = it.qty;
        $("#salesPrice").value = it.price;
      }else if(act==="del"){
        salesItems.splice(idx,1);
        refreshSalesItems();
      }
    }));
    refreshSalesTotals();
  }
  function refreshSalesTotals(){
    const t = calcInvoice(salesItems, Number($("#salesTax").value||0));
    $("#salesSub").textContent = t.sub.toFixed(2);
    $("#salesTaxAmt").textContent = t.taxAmt.toFixed(2);
    $("#salesTotal").textContent = t.total.toFixed(2);
  }
  function customerBalance(cid){
    const sales = db.sales.filter(s=>s.customerId===cid).reduce((a,s)=>a+s.total,0);
    const cashIn = db.cash.filter(c=>c.desc.includes("تحصيل فاتورة بيع") && c.type==="in").reduce((a,c)=>a+c.amount,0);
    // naive: all cash in considered from all customers
    // For demo, approximate using sales method cash credit split:
    const creditSales = db.sales.filter(s=>s.customerId===cid && s.method==="credit").reduce((a,s)=>a+s.total,0);
    const cashSales = db.sales.filter(s=>s.customerId===cid && s.method==="cash").reduce((a,s)=>a+s.total,0);
    // Assume cash sales settled immediately
    return creditSales; // pending balance
  }

  // Purchases
  let purchItems = [];
  function bindPurch(){
    $("#purchProduct").innerHTML = productOptions();
    $("#purchDate").value = nowISO();
    $("#purchTax").value = db.settings.defaultTax || 0;

    $("#purchSupplier").addEventListener("change", ()=>{
      $("#purchPrevBalance").value = formatMoney(supplierBalance(Number($("#purchSupplier").value||0)));
    });

    $("#addPurchItem").addEventListener("click", ()=>{
      const pid = Number($("#purchProduct").value);
      const qty = Number($("#purchQty").value||0);
      const price = Number($("#purchPrice").value||0) || (db.products.find(p=>p.id===pid)?.price || 0);
      if(!pid || qty<=0) return alert("اختر منتجاً وحدد كمية صحيحة");
      purchItems.push({productId:pid, qty, price});
      $("#purchQty").value=""; $("#purchPrice").value="";
      refreshPurchItems();
    });
    $("#purchTax").addEventListener("input", refreshPurchTotals);

    $("#purchForm").addEventListener("submit", (e)=>{
      e.preventDefault();
      const sid = Number($("#purchSupplier").value||0);
      if(!sid) return alert("اختر المورد");
      if(!purchItems.length) return alert("أضف عناصر للفاتورة");
      const calc = calcInvoice(purchItems, Number($("#purchTax").value||0));
      const inv = {
        id: nextId("purch"),
        date: $("#purchDate").value || nowISO(),
        supplierId: sid,
        items: purchItems.map(x=>({...x})),
        tax: Number($("#purchTax").value||0),
        total: Number(calc.total.toFixed(2)),
        method: $("#purchPayMethod").value || "cash"
      };
      db.purchases.push(inv);
      // stock update
      purchItems.forEach(it=>{
        const p = db.products.find(x=>x.id===it.productId);
        if(p) p.qty += Number(it.qty||0);
      });
      // cashbox if cash
      if(inv.method==="cash"){
        db.cash.push({id:nextId("cash"), type:"out", desc:`سداد فاتورة شراء #${inv.id}`, amount:inv.total, date:inv.date});
      }
      saveDB(db);
      toast("تم حفظ فاتورة الشراء");
      purchItems = [];
      refreshPurch();
    });
    $("#newPurchInvoice").addEventListener("click", ()=>{
      purchItems = [];
      $("#purchItemsTable").innerHTML = "";
      $("#purchDate").value = nowISO();
      $("#purchTax").value = db.settings.defaultTax||0;
      $("#purchSupplier").value = "";
      $("#purchPrevBalance").value = "";
      refreshPurchTotals();
    });

    refreshPurch();
  }
  function refreshPurch(){
    $("#purchProduct").innerHTML = productOptions();
    refreshPurchItems();
    const rows = db.purchases.slice().reverse().map(inv=>[
      inv.id, inv.date, (db.suppliers.find(s=>s.id===inv.supplierId)?.name)||"غير معروف",
      formatMoney(inv.total), inv.method==="cash"?"نقدي":"آجل",
      `<div class="action-btns">
        <button class="btn btn-outline" data-act="view" data-id="${inv.id}">عرض</button>
        <button class="btn btn-danger" data-act="del" data-id="${inv.id}">حذف</button>
      </div>`
    ]);
    $("#purchInvoicesTable").innerHTML = renderTable(["#","التاريخ","المورد","الإجمالي","الدفع","إجراءات"], rows);
    $("#purchInvoicesTable").querySelectorAll("button").forEach(b=>b.addEventListener("click", async ()=>{
      const id = Number(b.getAttribute("data-id"));
      const inv = db.purchases.find(x=>x.id===id);
      const act = b.getAttribute("data-act");
      if(act==="view" && inv){
        $("#purchSupplier").value = inv.supplierId;
        $("#purchDate").value = inv.date;
        $("#purchTax").value = inv.tax;
        purchItems = inv.items.map(x=>({...x}));
        $("#purchPayMethod").value = inv.method;
        $("#purchPrevBalance").value = formatMoney(supplierBalance(inv.supplierId));
        refreshPurchItems();
        window.scrollTo({top:0,behavior:"smooth"});
      }else if(act==="del"){
        if(await confirmDialog("حذف الفاتورة؟")){
          // rollback stock
          const inv = db.purchases.find(x=>x.id===id);
          if(inv){
            inv.items.forEach(it=>{
              const p = db.products.find(x=>x.id===it.productId);
              if(p) p.qty -= Number(it.qty||0);
            });
          }
          db.purchases = db.purchases.filter(x=>x.id!==id);
          db.cash = db.cash.filter(c=>!(c.desc===`سداد فاتورة شراء #${id}`));
          saveDB(db); refreshPurch(); toast("تم الحذف");
        }
      }
    }));
    const today = nowISO();
    const purchToday = db.purchases.filter(s=>s.date===today).reduce((a,s)=>a+s.total,0);
    $("#statPurchToday").textContent = purchToday.toFixed(2);
    updateCashBalance();
  }
  function refreshPurchItems(){
    const rows = purchItems.map((it,idx)=>{
      const p = db.products.find(x=>x.id===it.productId);
      return [
        idx+1, p?.name||it.productId, it.qty, formatMoney(it.price), formatMoney(it.qty*it.price),
        `<div class="action-btns">
          <button class="btn btn-warning" data-act="edit" data-idx="${idx}">تعديل</button>
          <button class="btn btn-danger" data-act="del" data-idx="${idx}">حذف</button>
        </div>`
      ];
    });
    $("#purchItemsTable").innerHTML = renderTable(["#","المنتج","الكمية","السعر","الإجمالي","إجراءات"], rows);
    $("#purchItemsTable").querySelectorAll("button").forEach(b=>b.addEventListener("click", ()=>{
      const idx = Number(b.getAttribute("data-idx"));
      const act = b.getAttribute("data-act");
      if(act==="edit"){
        const it = purchItems[idx];
        $("#purchProduct").value = it.productId;
        $("#purchQty").value = it.qty;
        $("#purchPrice").value = it.price;
      }else if(act==="del"){
        purchItems.splice(idx,1);
        refreshPurchItems();
      }
    }));
    refreshPurchTotals();
  }
  function refreshPurchTotals(){
    const t = calcInvoice(purchItems, Number($("#purchTax").value||0));
    $("#purchSub").textContent = t.sub.toFixed(2);
    $("#purchTaxAmt").textContent = t.taxAmt.toFixed(2);
    $("#purchTotal").textContent = t.total.toFixed(2);
  }
  function supplierBalance(sid){
    const purchases = db.purchases.filter(p=>p.supplierId===sid).reduce((a,s)=>a+s.total,0);
    const creditPurch = db.purchases.filter(p=>p.supplierId===sid && p.method==="credit").reduce((a,s)=>a+s.total,0);
    return creditPurch; // pending payable
  }

  // Cashbox
  function bindCash(){
    $("#cashDate").value = nowISO();
    $("#cashForm").addEventListener("submit", (e)=>{
      e.preventDefault();
      const item = { id: nextId("cash"),
        type: $("#cashType").value,
        desc: $("#cashDesc").value.trim(),
        amount: Number($("#cashAmount").value||0),
        date: $("#cashDate").value||nowISO()
      };
      if(item.amount<=0) return alert("المبلغ غير صالح");
      db.cash.push(item); saveDB(db); toast("تمت الإضافة");
      resetCashForm(); refreshCash();
    });
    $("#resetCashForm").addEventListener("click", resetCashForm);
    refreshCash();
  }
  function resetCashForm(){ $("#cashType").value="in"; $("#cashDesc").value=""; $("#cashAmount").value=""; $("#cashDate").value=nowISO(); }
  function refreshCash(){
    const rows = db.cash.slice().reverse().map(c=>[
      c.id, c.date, c.type==="in"?"داخل":"خارج", c.desc||"", formatMoney(c.amount),
      `<div class="action-btns">
        <button class="btn btn-danger" data-act="del" data-id="${c.id}">حذف</button>
      </div>`
    ]);
    $("#cashTable").innerHTML = renderTable(["#","التاريخ","النوع","الوصف","المبلغ","إجراءات"], rows);
    $("#cashTable").querySelectorAll("button").forEach(b=>b.addEventListener("click", async ()=>{
      const id = Number(b.getAttribute("data-id"));
      if(await confirmDialog("حذف الحركة؟")){
        db.cash = db.cash.filter(x=>x.id!==id); saveDB(db); refreshCash(); toast("تم الحذف");
      }
    }));
    updateCashBalance();
  }
  function updateCashBalance(){
    const bal = db.cash.reduce((a,c)=> a + (c.type==="in"?c.amount:-c.amount), 0);
    $("#cashBalance").textContent = bal.toFixed(2);
    $("#statCash").textContent = bal.toFixed(2);
  }

  // Expenses
  function bindExpenses(){
    $("#expDate").value = nowISO();
    $("#expForm").addEventListener("submit", (e)=>{
      e.preventDefault();
      const item = {
        id: nextId("expense"),
        cat: $("#expCat").value.trim(),
        desc: $("#expDesc").value.trim(),
        amount: Number($("#expAmount").value||0),
        date: $("#expDate").value||nowISO()
      };
      if(!item.cat || item.amount<=0) return alert("أدخل التصنيف والمبلغ");
      db.expenses.push(item); saveDB(db); toast("تم الحفظ");
      resetExpForm(); refreshExpenses();
    });
    $("#resetExpForm").addEventListener("click", resetExpForm);
    refreshExpenses();
  }
  function resetExpForm(){ $("#expCat").value=""; $("#expDesc").value=""; $("#expAmount").value=""; $("#expDate").value=nowISO(); }
  function refreshExpenses(){
    const rows = db.expenses.slice().reverse().map(e=>[
      e.id, e.date, e.cat, e.desc||"", formatMoney(e.amount),
      `<div class="action-btns">
        <button class="btn btn-danger" data-act="del" data-id="${e.id}">حذف</button>
      </div>`
    ]);
    $("#expensesTable").innerHTML = renderTable(["#","التاريخ","التصنيف","الوصف","المبلغ","إجراءات"], rows);
    $("#expensesTable").querySelectorAll("button").forEach(b=>b.addEventListener("click", async ()=>{
      const id = Number(b.getAttribute("data-id"));
      if(await confirmDialog("حذف المصروف؟")){
        db.expenses = db.expenses.filter(x=>x.id!==id); saveDB(db); refreshExpenses(); toast("تم الحذف");
      }
    }));
  }

  // Reports
  $("#btnGenerateReport").addEventListener("click", (e)=>{
    e.preventDefault();
    const type = $("#reportType").value;
    const from = $("#reportFrom").value || null;
    const to = $("#reportTo").value || null;
    let html = "";
    if(type==="sales"){
      const rows = db.sales.filter(s=>betweenDates(s.date,from,to)).map(s=>[s.id,s.date, db.customers.find(c=>c.id===s.customerId)?.name||"", formatMoney(s.total), s.method==="cash"?"نقدي":"آجل"]);
      html = renderTable(["#","التاريخ","العميل","الإجمالي","الدفع"], rows);
    }else if(type==="purchases"){
      const rows = db.purchases.filter(s=>betweenDates(s.date,from,to)).map(s=>[s.id,s.date, db.suppliers.find(c=>c.id===s.supplierId)?.name||"", formatMoney(s.total), s.method==="cash"?"نقدي":"آجل"]);
      html = renderTable(["#","التاريخ","المورد","الإجمالي","الدفع"], rows);
    }else if(type==="profit"){
      const sales = db.sales.filter(s=>betweenDates(s.date,from,to)).reduce((a,s)=>a+s.total,0);
      const purchases = db.purchases.filter(s=>betweenDates(s.date,from,to)).reduce((a,s)=>a+s.total,0);
      const expenses = db.expenses.filter(s=>betweenDates(s.date,from,to)).reduce((a,s)=>a+s.amount,0);
      const profit = sales - purchases - expenses;
      html = renderTable(["بند","القيمة"], [
        ["إجمالي المبيعات", formatMoney(sales)],
        ["إجمالي المشتريات", formatMoney(purchases)],
        ["إجمالي المصروفات", formatMoney(expenses)],
        ["صافي الربح/الخسارة", formatMoney(profit)]
      ]);
    }else if(type==="stock"){
      const rows = db.products.map(p=>[p.id,p.name,p.category,p.qty,p.min||0]);
      html = renderTable(["#","المنتج","الفئة","الكمية","حد التنبيه"], rows);
    }else if(type==="cashflow"){
      const rows = db.cash.filter(c=>betweenDates(c.date,from,to)).map(c=>[c.id,c.date, c.type==="in"?"داخل":"خارج", c.desc||"", formatMoney(c.amount)]);
      html = renderTable(["#","التاريخ","النوع","الوصف","المبلغ"], rows);
    }else if(type==="customer-statement"){
      const cid = prompt("أدخل رقم العميل (ID) لعرض كشف حساب:");
      if(!cid) return;
      const id = Number(cid);
      const cust = db.customers.find(c=>c.id===id);
      const sales = db.sales.filter(s=>s.customerId===id && betweenDates(s.date,from,to));
      const rows = sales.map(s=>[s.id,s.date,"فاتورة بيع", formatMoney(s.total), s.method==="cash"?"نقدي":"آجل"]);
      const bal = customerBalance(id);
      html = `<h4>كشف حساب عميل: ${cust?.name||id}</h4>` + renderTable(["#","التاريخ","نوع","المبلغ","الدفع"], rows) + `<p>الرصيد الحالي: <strong>${formatMoney(bal)}</strong></p>`;
    }else if(type==="supplier-statement"){
      const sid = prompt("أدخل رقم المورد (ID) لعرض كشف الحساب:");
      if(!sid) return;
      const id = Number(sid);
      const sup = db.suppliers.find(c=>c.id===id);
      const purch = db.purchases.filter(s=>s.supplierId===id && betweenDates(s.date,from,to));
      const rows = purch.map(s=>[s.id,s.date,"فاتورة شراء", formatMoney(s.total), s.method==="cash"?"نقدي":"آجل"]);
      const bal = supplierBalance(id);
      html = `<h4>كشف حساب مورد: ${sup?.name||id}</h4>` + renderTable(["#","التاريخ","نوع","المبلغ","الدفع"], rows) + `<p>الرصيد الحالي: <strong>${formatMoney(bal)}</strong></p>`;
    }
    $("#reportContainer").innerHTML = html;
  });
  $("#btnPrintReport").addEventListener("click", ()=> printSection("reportContainer"));
  $("#btnPrintDashboard").addEventListener("click", ()=> printSection("view-dashboard"));

  function printSection(id){
    const w = window.open("", "_blank");
    w.document.write(`<html dir="rtl"><head><title>تقرير</title><style>body{font-family:tahoma,sans-serif;padding:16px} table{width:100%;border-collapse:collapse} th,td{border:1px solid #888;padding:6px;text-align:center} th{background:#eee}</style></head><body>${document.getElementById(id).innerHTML}</body></html>`);
    w.document.close(); w.focus(); w.print();
  }

  // Dashboard refresh
  function refreshDashboard(){
    refreshLowStock();
  }

  // Global refresh
  function refreshAll(){
    refreshDashboard();
    refreshProducts();
    refreshCustomers();
    refreshSuppliers();
    refreshSales();
    refreshPurch();
    refreshCash();
    refreshExpenses();
  }

  function initApp(){
    bindProducts();
    bindCustomers();
    bindSuppliers();
    bindSales();
    bindPurch();
    bindCash();
    bindExpenses();
    refreshAll();
  }

  // First paint
  if(db.session.loggedIn){ initApp(); }

})();